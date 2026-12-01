/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyNotes,
  applyRepairs,
  extractFacts,
  flagSegments,
  formatTime,
  notesToMarkdown,
} from '../src/lib/quality';
import { processLecture, segmentsFromGroq, type GroqSegment } from '../src/lib/pipeline';
import type { Lecture } from '../src/lib/types';

const raw: GroqSegment[] = [
  {
    start: 0,
    end: 4,
    text: ' Good morning class.',
    avg_logprob: -0.1,
    no_speech_prob: 0.01,
    compression_ratio: 1.2,
  },
  {
    start: 4,
    end: 9,
    text: ' Stress is force per unit area.',
    avg_logprob: -0.2,
    no_speech_prob: 0.01,
    compression_ratio: 1.3,
  },
  {
    start: 9,
    end: 14,
    text: ' The yield stress is 250 megapascals.',
    avg_logprob: -0.9,
    no_speech_prob: 0.1,
    compression_ratio: 1.4,
  },
  {
    start: 14,
    end: 18,
    text: ' Thank you.',
    avg_logprob: -0.2,
    no_speech_prob: 0.9,
    compression_ratio: 1.1,
  },
  {
    start: 18,
    end: 22,
    text: ' Thank you.',
    avg_logprob: -0.2,
    no_speech_prob: 0.1,
    compression_ratio: 1.1,
  },
];
const base = (): Lecture => ({
  id: '1',
  course: 'MEE 501',
  terms: 'stress',
  createdAt: 'x',
  durationSec: 22,
  status: 'recorded',
  segments: [],
  notes: null,
  error: null,
});

test('formats times', () => {
  assert.equal(formatTime(65), '01:05');
  assert.equal(formatTime(3661), '1:01:01');
});

test('spoken and written numbers match', () => {
  assert.deepEqual(extractFacts('two hundred and fifty MPa'), extractFacts('250 megapascals'));
  assert.deepEqual(extractFacts('three point five kN'), extractFacts('3.5 kilonewtons'));
  assert.deepEqual(extractFacts('1,200 rpm'), extractFacts('twelve hundred rpm'));
  assert.deepEqual(extractFacts('one of the main ideas'), []);
  assert.deepEqual(extractFacts('one newton'), extractFacts('1 N'));
  assert.notDeepEqual(extractFacts('250 MPa'), extractFacts('350 MPa'));
  assert.notDeepEqual(extractFacts('250 MPa'), extractFacts('250 kPa'));
});

test('flags weak, silent and repeated segments', () => {
  const s = flagSegments(segmentsFromGroq(raw));
  assert.deepEqual(
    s.map((x) => x.flags.length > 0),
    [false, false, true, true, true],
  );
  assert.ok(s[2].flags.includes('low_confidence'));
  assert.ok(s[3].flags.includes('maybe_no_speech'));
  assert.ok(s[4].flags.includes('repeated'));
});

test('a repair that changes a number is never marked fixed', () => {
  const s = flagSegments(segmentsFromGroq(raw));
  const out = applyRepairs(s, [
    { id: 2, text: 'The yield stress is 350 megapascals.', status: 'fixed' },
    { id: 3, text: '', status: 'fixed' },
    { id: 1, text: 'hacked', status: 'fixed' },
  ]);
  assert.equal(out[2].status, 'likely');
  assert.equal(out[3].status, 'inaudible');
  assert.equal(out[1].text, 'Stress is force per unit area.');
  assert.equal(out[4].status, 'likely');
});

test('notes with unsupported numbers are marked for checking', () => {
  const s = applyRepairs(flagSegments(segmentsFromGroq(raw)), [
    { id: 2, text: 'The yield stress is 250 megapascals.', status: 'fixed' },
  ]);
  const { notes, segments } = applyNotes(s, {
    title: 'Stress',
    summary: 'Intro.',
    chatterRanges: [{ fromId: 0, toId: 1 }],
    sections: [
      {
        heading: 'Basics',
        points: [
          { text: 'Stress is force per unit area.', type: 'definition', segmentIds: [1] },
          { text: 'Yield stress is 250 MPa.', type: 'point', segmentIds: [2] },
          { text: 'Yield stress is 300 MPa.', type: 'point', segmentIds: [2] },
          { text: 'Made up.', type: 'weird', segmentIds: [99] },
        ],
      },
    ],
    announcements: [],
  });
  assert.deepEqual(
    notes.sections[0].points.map((p) => p.needsCheck),
    [false, false, true, true],
  );
  assert.equal(notes.sections[0].points[3].type, 'point');
  assert.equal(segments[0].kind, 'chatter');
  assert.equal(segments[1].kind, 'teaching');
  assert.match(notesToMarkdown({ ...base(), notes }), /300 MPa\. \(check this\)/);
});

test('pipeline runs end to end and resumes after a failure', async () => {
  const saved: Lecture[] = [];
  let transcribes = 0;
  let notesCalls = 0;
  const deps = {
    transcribe: async () => {
      transcribes += 1;
      return raw;
    },
    generate: async <T>() => {
      notesCalls += 1;
      if (notesCalls === 1) throw new Error('offline');
      return {
        title: 'Stress',
        summary: 'S',
        chatterRanges: [],
        announcements: [],
        sections: [
          {
            heading: 'H',
            points: [{ text: 'Yield stress is 250 MPa.', type: 'point', segmentIds: [2] }],
          },
        ],
      } as T;
    },
    save: async (l: Lecture) => {
      saved.push(l);
    },
    progress: () => {},
  };
  const failed = await processLecture(base(), deps);
  assert.equal(failed.status, 'repaired');
  assert.equal(failed.error, 'offline');
  const done = await processLecture(failed, deps);
  assert.equal(done.status, 'ready');
  assert.equal(done.error, null);
  assert.equal(transcribes, 1);
  assert.equal(notesCalls, 2);
  assert.equal(done.notes?.sections[0].points[0].needsCheck, true);
});
