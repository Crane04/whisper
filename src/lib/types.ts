export type LectureStatus = 'recorded' | 'transcribed' | 'repaired' | 'ready';
export type SegmentStatus = 'clear' | 'fixed' | 'likely' | 'inaudible';
export type SegmentKind = 'teaching' | 'admin' | 'chatter';
export type PointType = 'point' | 'definition' | 'formula' | 'example' | 'emphasis';

export interface Segment {
  id: number;
  start: number;
  end: number;
  text: string;
  original: string;
  avgLogprob: number;
  noSpeechProb: number;
  compressionRatio: number;
  flags: string[];
  status: SegmentStatus;
  kind: SegmentKind;
}

export interface NotePoint {
  text: string;
  type: PointType;
  segmentIds: number[];
  needsCheck: boolean;
}

export interface NoteSection {
  heading: string;
  points: NotePoint[];
}

export interface Notes {
  title: string;
  summary: string;
  sections: NoteSection[];
  announcements: NotePoint[];
}

export interface Lecture {
  id: string;
  course: string;
  terms: string;
  createdAt: string;
  durationSec: number;
  status: LectureStatus;
  segments: Segment[];
  notes: Notes | null;
  error: string | null;
}

export interface ApiKeys {
  groq: string;
}

export const GROQ_MODEL = 'whisper-large-v3';
export const GROQ_NOTES_MODEL = 'openai/gpt-oss-20b';
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_RECORDING_SEC = 2 * 60 * 60 + 15 * 60;
