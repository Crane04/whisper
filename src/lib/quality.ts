import type { Lecture, NotePoint, Notes, PointType, Segment, SegmentStatus } from './types';

export const THRESHOLDS = { logprob: -0.5, noSpeech: 0.6, highCompression: 2.4 };

export function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${sec}`
    : `${String(m).padStart(2, '0')}:${sec}`;
}

const normalize = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export function flagSegment(s: Segment, previous?: Segment): string[] {
  const flags: string[] = [];
  if (s.avgLogprob < THRESHOLDS.logprob) flags.push('low_confidence');
  if (s.noSpeechProb > THRESHOLDS.noSpeech) flags.push('maybe_no_speech');
  if (s.compressionRatio > THRESHOLDS.highCompression) flags.push('repetitive');
  const text = normalize(s.text);
  if (!text) flags.push('empty');
  if (previous && text && text === normalize(previous.original)) flags.push('repeated');
  return flags;
}

export function flagSegments(segments: Segment[]): Segment[] {
  return segments.map((s, i) => {
    const flags = flagSegment(s, segments[i - 1]);
    return { ...s, flags, status: flags.length ? 'likely' : 'clear' };
  });
}

const SMALL: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
const SCALE: Record<string, number> = { hundred: 100, thousand: 1000, million: 1000000 };

const UNITS: Record<string, string> = {
  n: 'newton',
  newton: 'newton',
  newtons: 'newton',
  kn: 'kilonewton',
  kilonewton: 'kilonewton',
  kilonewtons: 'kilonewton',
  pa: 'pascal',
  pascal: 'pascal',
  pascals: 'pascal',
  kpa: 'kilopascal',
  kilopascal: 'kilopascal',
  kilopascals: 'kilopascal',
  mpa: 'megapascal',
  megapascal: 'megapascal',
  megapascals: 'megapascal',
  gpa: 'gigapascal',
  gigapascal: 'gigapascal',
  gigapascals: 'gigapascal',
  j: 'joule',
  joule: 'joule',
  joules: 'joule',
  kj: 'kilojoule',
  kilojoule: 'kilojoule',
  kilojoules: 'kilojoule',
  w: 'watt',
  watt: 'watt',
  watts: 'watt',
  kw: 'kilowatt',
  kilowatt: 'kilowatt',
  kilowatts: 'kilowatt',
  kg: 'kilogram',
  kilogram: 'kilogram',
  kilograms: 'kilogram',
  g: 'gram',
  gram: 'gram',
  grams: 'gram',
  m: 'metre',
  metre: 'metre',
  metres: 'metre',
  meter: 'metre',
  meters: 'metre',
  mm: 'millimetre',
  millimetre: 'millimetre',
  millimetres: 'millimetre',
  millimeter: 'millimetre',
  millimeters: 'millimetre',
  cm: 'centimetre',
  centimetre: 'centimetre',
  centimetres: 'centimetre',
  centimeter: 'centimetre',
  centimeters: 'centimetre',
  km: 'kilometre',
  kilometre: 'kilometre',
  kilometres: 'kilometre',
  kilometer: 'kilometre',
  kilometers: 'kilometre',
  rpm: 'rpm',
  hz: 'hertz',
  hertz: 'hertz',
  kelvin: 'kelvin',
  celsius: 'celsius',
  degree: 'degree',
  degrees: 'degree',
  percent: 'percent',
  v: 'volt',
  volt: 'volt',
  volts: 'volt',
  a: '',
  amp: 'ampere',
  amps: 'ampere',
  ampere: 'ampere',
  amperes: 'ampere',
};

const isNumberContext = (next?: string) =>
  !!next && (next in SCALE || next === 'point' || !!UNITS[next]);

/** Numbers and units in a sentence, so digits and spoken forms compare equal. */
export function extractFacts(text: string): string[] {
  const facts = new Set<string>();
  const tokens =
    text
      .toLowerCase()
      .replace(/(\d),(?=\d{3}\b)/g, '$1')
      .replace(/%/g, ' percent ')
      .replace(/(\d)([a-z]+)/g, '$1 $2')
      .match(/\d+(?:\.\d+)?|[a-z]+/g) ?? [];
  let current: number | null = null;
  let total = 0;
  let i = 0;
  const flush = () => {
    if (current !== null || total > 0) facts.add(`#${total + (current ?? 0)}`);
    current = null;
    total = 0;
  };
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^\d/.test(t)) {
      flush();
      facts.add(`#${Number(t)}`);
    } else if (t === 'one' && current === null && total === 0 && !isNumberContext(tokens[i + 1])) {
      flush(); // "one of the", "no one" are ordinary words
    } else if (t in SMALL) {
      current = (current ?? 0) + SMALL[t];
    } else if (t in SCALE && (current !== null || total > 0)) {
      const scaled: number = (current ?? 1) * SCALE[t];
      if (SCALE[t] >= 1000) {
        total += scaled;
        current = null;
      } else current = scaled;
    } else if (t === 'and' && (current !== null || total > 0) && (tokens[i + 1] ?? '') in SMALL) {
      // "two hundred and five" stays one number
    } else if (t === 'point' && (current !== null || total > 0) && (tokens[i + 1] ?? '') in SMALL) {
      let digits = '';
      while ((tokens[i + 1] ?? '') in SMALL && SMALL[tokens[i + 1]] < 10) {
        digits += SMALL[tokens[i + 1]];
        i += 1;
      }
      facts.add(`#${Number(`${total + (current ?? 0)}.${digits || 0}`)}`);
      current = null;
      total = 0;
    } else {
      flush();
      if (UNITS[t]) facts.add(`u:${UNITS[t]}`);
    }
    i += 1;
  }
  flush();
  return [...facts].sort();
}

const sameFacts = (a: string, b: string) => extractFacts(a).join('|') === extractFacts(b).join('|');

export interface Repair {
  id: number;
  text: string;
  status: 'fixed' | 'likely' | 'inaudible';
}

export function applyRepairs(segments: Segment[], repairs: Repair[]): Segment[] {
  const byId = new Map(repairs.map((r) => [r.id, r]));
  return segments.map((s) => {
    if (!s.flags.length) return s;
    const r = byId.get(s.id);
    if (!r) return { ...s, status: 'likely' as SegmentStatus };
    const text = r.text.trim();
    if (r.status === 'inaudible' || !text)
      return { ...s, text: '', status: 'inaudible' as SegmentStatus };
    const status: SegmentStatus =
      r.status === 'fixed' && sameFacts(s.original, text) ? 'fixed' : 'likely';
    return { ...s, text, status };
  });
}

export interface RawPoint {
  text: string;
  type: string;
  segmentIds: number[];
}
export interface RawNotes {
  title: string;
  summary: string;
  chatterRanges: { fromId: number; toId: number }[];
  sections: { heading: string; points: RawPoint[] }[];
  announcements: RawPoint[];
}

const TYPES: PointType[] = ['point', 'definition', 'formula', 'example', 'emphasis'];

export function verifyPoint(raw: RawPoint, byId: Map<number, Segment>): NotePoint {
  const cited = raw.segmentIds
    .map((id) => byId.get(id))
    .filter((s): s is Segment => !!s && s.status !== 'inaudible');
  const heard = new Set(cited.flatMap((s) => extractFacts(s.text)));
  const factsOk = extractFacts(raw.text).every((f) => heard.has(f));
  return {
    text: raw.text.trim(),
    type: TYPES.includes(raw.type as PointType) ? (raw.type as PointType) : 'point',
    segmentIds: cited.map((s) => s.id),
    needsCheck: !cited.length || !factsOk || cited.some((s) => s.status === 'likely'),
  };
}

export function applyNotes(
  segments: Segment[],
  raw: RawNotes,
): { segments: Segment[]; notes: Notes } {
  const byId = new Map(segments.map((s) => [s.id, s]));
  const notes: Notes = {
    title: raw.title.trim(),
    summary: raw.summary.trim(),
    sections: raw.sections.map((s) => ({
      heading: s.heading.trim(),
      points: s.points.map((p) => verifyPoint(p, byId)),
    })),
    announcements: raw.announcements.map((p) => verifyPoint(p, byId)),
  };
  const used = new Set(notes.sections.flatMap((s) => s.points.flatMap((p) => p.segmentIds)));
  const admin = new Set(notes.announcements.flatMap((p) => p.segmentIds));
  const inChatter = (id: number) => raw.chatterRanges.some((r) => id >= r.fromId && id <= r.toId);
  return {
    notes,
    segments: segments.map((s) => ({
      ...s,
      kind: admin.has(s.id) ? 'admin' : !used.has(s.id) && inChatter(s.id) ? 'chatter' : 'teaching',
    })),
  };
}

export function notesToMarkdown(lecture: Lecture): string {
  const n = lecture.notes;
  if (!n) return '';
  const line = (p: NotePoint) => `- ${p.text}${p.needsCheck ? ' (check this)' : ''}`;
  const parts = [`# ${n.title}`, lecture.course, '', n.summary, ''];
  if (n.announcements.length) parts.push('## Announcements', ...n.announcements.map(line), '');
  for (const s of n.sections) parts.push(`## ${s.heading}`, ...s.points.map(line), '');
  return parts.join('\n').trim();
}
