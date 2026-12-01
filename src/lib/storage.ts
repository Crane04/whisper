import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import type { ApiKeys, Lecture } from './types';

const root = () => new Directory(Paths.document, 'lectures');
const folder = (id: string) => new Directory(root(), id);
const dataFile = (id: string) => new File(folder(id), 'lecture.json');
export const audioFile = (id: string) => new File(folder(id), 'audio.m4a');

export async function saveLecture(lecture: Lecture): Promise<void> {
  folder(lecture.id).create({ intermediates: true, idempotent: true });
  const file = dataFile(lecture.id);
  if (!file.exists) file.create();
  file.write(JSON.stringify(lecture));
}

export async function createLecture(
  recordingUri: string,
  course: string,
  terms: string,
  durationSec: number,
): Promise<Lecture> {
  const id = `${Date.now()}`;
  const lecture: Lecture = {
    id,
    course,
    terms,
    durationSec,
    createdAt: new Date().toISOString(),
    status: 'recorded',
    segments: [],
    notes: null,
    error: null,
  };
  folder(id).create({ intermediates: true, idempotent: true });
  new File(recordingUri).move(audioFile(id));
  await saveLecture(lecture);
  return lecture;
}

export async function getLecture(id: string): Promise<Lecture | null> {
  const file = dataFile(id);
  return file.exists ? (JSON.parse(await file.text()) as Lecture) : null;
}

export async function listLectures(): Promise<Lecture[]> {
  const dir = root();
  if (!dir.exists) return [];
  const items = await Promise.all(dir.list().map((d) => getLecture(d.name)));
  return items
    .filter((l): l is Lecture => !!l)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function deleteLecture(id: string): void {
  const dir = folder(id);
  if (dir.exists) dir.delete();
}

export async function getKeys(): Promise<ApiKeys> {
  const groq = await SecureStore.getItemAsync('groq_key');
  return { groq: groq ?? '' };
}

export async function saveKeys(keys: ApiKeys): Promise<void> {
  await SecureStore.setItemAsync('groq_key', keys.groq.trim());
}
