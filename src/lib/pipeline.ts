import { applyNotes, flagSegments, formatTime, type RawNotes } from './quality';
import type { Lecture, Segment } from './types';

export interface GroqSegment {
  id?: number;
  start: number;
  end: number;
  text: string;
  avg_logprob?: number;
  no_speech_prob?: number;
  compression_ratio?: number;
}

export function segmentsFromGroq(raw: GroqSegment[]): Segment[] {
  return raw.map((s, id) => ({
    id,
    start: s.start,
    end: s.end,
    text: s.text.trim(),
    original: s.text.trim(),
    avgLogprob: s.avg_logprob ?? 0,
    noSpeechProb: s.no_speech_prob ?? 0,
    compressionRatio: s.compression_ratio ?? 1,
    flags: [],
    status: 'clear',
    kind: 'teaching',
  }));
}

export function whisperPrompt(course: string, terms: string): string {
  return `University lecture. Course: ${course}. Terms: ${terms}`.slice(0, 700);
}

const POINT = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    type: { type: 'string', enum: ['point', 'definition', 'formula', 'example', 'emphasis'] },
    segmentIds: { type: 'array', items: { type: 'integer' } },
  },
  required: ['text', 'type', 'segmentIds'],
};

export const NOTES_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    chatterRanges: {
      type: 'array',
      items: {
        type: 'object',
        properties: { fromId: { type: 'integer' }, toId: { type: 'integer' } },
        required: ['fromId', 'toId'],
      },
    },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: { heading: { type: 'string' }, points: { type: 'array', items: POINT } },
        required: ['heading', 'points'],
      },
    },
    announcements: { type: 'array', items: POINT },
  },
  required: ['title', 'summary', 'chatterRanges', 'sections', 'announcements'],
};

export function notesPrompt(lecture: Lecture): string {
  const lines = lecture.segments.map(
    (s) =>
      `[${s.id}|${formatTime(s.start)}|${s.status}] ${s.status === 'inaudible' ? '(inaudible)' : s.text}`,
  );
  return `Turn this lecture transcript into study notes for a student who missed the class. Course: ${lecture.course}.
Each line is [id|time|status]. "likely" lines are uncertain. "inaudible" lines are gaps.
- title: the actual topic taught.
- summary: 2 or 3 plain sentences.
- sections: follow the order taught. Use type definition, formula, example, emphasis (something the lecturer stressed or said may come out in an exam) or point.
- announcements: tests, assignments, deadlines, venue or schedule changes, materials to get.
- chatterRanges: id ranges with no teaching value, such as greetings, side talk, noise, and attendance.
- Every item must list segmentIds for the exact lines that support it.
- Use only what is in the transcript. Do not add textbook knowledge. Do not fill gaps. If a formula or value is incomplete, say what is missing.

${lines.join('\n')}`;
}

export interface PipelineDeps {
  transcribe(lecture: Lecture): Promise<GroqSegment[]>;
  generate<T>(prompt: string, schema: object): Promise<T>;
  save(lecture: Lecture): Promise<void>;
  progress(message: string): void;
}

export async function processLecture(start: Lecture, deps: PipelineDeps): Promise<Lecture> {
  let lecture: Lecture = { ...start, error: null };
  const commit = async (next: Lecture) => {
    lecture = next;
    await deps.save(lecture);
  };
  try {
    if (lecture.status === 'recorded') {
      deps.progress('Transcribing the lecture');
      const raw = await deps.transcribe(lecture);
      if (!raw.length) throw new Error('No speech was found in this recording.');
      await commit({
        ...lecture,
        segments: flagSegments(segmentsFromGroq(raw)),
        status: 'transcribed',
      });
    }
    if (lecture.status === 'transcribed') {
      await commit({ ...lecture, status: 'repaired' });
    }
    if (lecture.status === 'repaired') {
      deps.progress('Writing your notes');
      const raw = await deps.generate<RawNotes>(notesPrompt(lecture), NOTES_SCHEMA);
      const { segments, notes } = applyNotes(lecture.segments, raw);
      await commit({ ...lecture, segments, notes, status: 'ready' });
    }
    return lecture;
  } catch (e) {
    await commit({ ...lecture, error: e instanceof Error ? e.message : 'Something went wrong.' });
    return lecture;
  }
}
