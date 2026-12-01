import { FileSystemUploadType, uploadAsync } from 'expo-file-system/legacy';
import { useSyncExternalStore } from 'react';
import { processLecture, whisperPrompt, type GroqSegment, type PipelineDeps } from './pipeline';
import { audioFile, getKeys, saveLecture } from './storage';
import {
  GROQ_MODEL,
  GROQ_NOTES_MODEL,
  MAX_UPLOAD_BYTES,
  type ApiKeys,
  type Lecture,
} from './types';

const MIME = 'audio/m4a';

async function transcribe(lecture: Lecture, keys: ApiKeys): Promise<GroqSegment[]> {
  const file = audioFile(lecture.id);
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('This recording is over the 25MB free limit.');
  const res = await uploadAsync('https://api.groq.com/openai/v1/audio/transcriptions', file.uri, {
    httpMethod: 'POST',
    uploadType: FileSystemUploadType.MULTIPART,
    fieldName: 'file',
    mimeType: MIME,
    headers: { Authorization: `Bearer ${keys.groq}` },
    parameters: {
      model: GROQ_MODEL,
      response_format: 'verbose_json',
      language: 'en',
      temperature: '0',
      prompt: whisperPrompt(lecture.course, lecture.terms),
    },
  });
  if (res.status === 429) throw new Error('Groq free limit reached. Try again later.');
  if (res.status < 200 || res.status >= 300)
    throw new Error(`Groq error ${res.status}: ${res.body.slice(0, 200)}`);
  return (JSON.parse(res.body).segments ?? []) as GroqSegment[];
}

async function generateNotes<T>(prompt: string, schema: object, keys: ApiKeys): Promise<T> {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${keys.groq}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: GROQ_NOTES_MODEL,
      temperature: 0.1,
      messages: [
        {
          role: 'system',
          content:
            'Create accurate study notes from the supplied lecture transcript. Return only the requested JSON.',
        },
        { role: 'user', content: prompt },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'lecture_notes', strict: false, schema },
      },
    }),
  });
  const body = await response.text();
  if (response.status === 429)
    throw new Error('Groq free limit reached. Please try again shortly.');
  if (!response.ok) throw new Error(`Groq notes error ${response.status}: ${body.slice(0, 200)}`);
  const content = JSON.parse(body).choices?.[0]?.message?.content;
  if (!content) throw new Error('Groq returned no notes. Please try again.');
  return JSON.parse(content) as T;
}

const running = new Map<string, string>();
const listeners = new Set<() => void>();
const diagnostics = new Map<string, string[]>();
const emit = () => listeners.forEach((l) => l());

const log = (id: string, message: string) => {
  const time = new Date().toISOString().slice(11, 19);
  diagnostics.set(id, [...(diagnostics.get(id) ?? []), `${time}  ${message}`].slice(-30));
};

export function diagnosticsForLecture(id: string): string {
  const entries = diagnostics.get(id) ?? [];
  return [`Whisper diagnostics`, `Lecture: ${id}`, ...entries].join('\n');
}

export function useProgress(id: string): string | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => running.get(id),
  );
}

export async function runLecture(lecture: Lecture, onSaved: (l: Lecture) => void): Promise<void> {
  if (running.has(lecture.id)) return;
  diagnostics.set(lecture.id, []);
  log(lecture.id, `Processing started (${lecture.durationSec}s recording)`);
  running.set(lecture.id, 'Starting');
  emit();
  try {
    const keys = await getKeys();
    if (!keys.groq) {
      log(lecture.id, 'Stopped: Groq key is missing');
      const next = { ...lecture, error: 'Add your Groq key in Settings first.' };
      await saveLecture(next);
      onSaved(next);
      return;
    }
    log(lecture.id, `Groq notes model: ${GROQ_NOTES_MODEL}`);
    const deps: PipelineDeps = {
      transcribe: async (l) => {
        log(l.id, 'Groq transcription requested');
        const segments = await transcribe(l, keys);
        log(l.id, `Groq transcription complete (${segments.length} segments)`);
        return segments;
      },
      generate: (prompt, schema) => generateNotes(prompt, schema, keys),
      save: async (l) => {
        if (l.error) log(l.id, `Stopped: ${l.error}`);
        if (l.status === 'ready') log(l.id, 'Processing complete');
        await saveLecture(l);
        onSaved(l);
      },
      progress: (m) => {
        log(lecture.id, m);
        running.set(lecture.id, m);
        emit();
      },
    };
    await processLecture(lecture, deps);
  } finally {
    running.delete(lecture.id);
    emit();
  }
}
