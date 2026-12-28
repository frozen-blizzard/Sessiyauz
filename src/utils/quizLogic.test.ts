import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTestScore,
  classifyVerificationStatus,
  countVerifiedQuestions,
  detectFileKind,
  formatDurationUz,
  formatFileSize,
  getDisplayOptionsForQuestion,
  selectQuestionIdsForTest,
  shuffleWithSeed,
} from './quizLogic';

test('shuffleWithSeed is deterministic and preserves elements', () => {
  const input = ['A', 'B', 'C', 'D', 'E'];
  const first = shuffleWithSeed(input, 42);
  const second = shuffleWithSeed(input, 42);
  assert.deepEqual(first, second);
  assert.deepEqual([...first].sort(), [...input].sort());
});

test('getDisplayOptionsForQuestion leaves order unchanged when randomizeOptions is false', () => {
  const options = [
    { id: 'A', text: 'Bir' },
    { id: 'B', text: 'Ikki' },
    { id: 'C', text: 'Uch' },
    { id: 'D', text: 'To‘rt' },
  ];
  const result = getDisplayOptionsForQuestion({ options, number: 1 }, false, 123);
  assert.deepEqual(result, options);
});

test('selectQuestionIdsForTest filters unverified questions and limits count', () => {
  const questions = [
    { id: 'q1', finalAnswerId: 'A' },
    { id: 'q2', finalAnswerId: '' },
    { id: 'q3', finalAnswerId: 'B' },
    { id: 'q4', finalAnswerId: 'C' },
  ];
  const ids = selectQuestionIdsForTest(questions, 2, false, 7, true);
  assert.deepEqual(ids, ['q1', 'q3']);
});

test('calculateTestScore computes exact counts, percentage, and wrong ids', () => {
  const qMap = new Map([
    ['q1', { id: 'q1', finalAnswerId: 'A' }],
    ['q2', { id: 'q2', finalAnswerId: 'B' }],
    ['q3', { id: 'q3', finalAnswerId: 'C' }],
    ['q4', { id: 'q4', finalAnswerId: 'D' }],
  ]);
  const summary = calculateTestScore(
    ['q1', 'q2', 'q3', 'q4'],
    { q1: 'a', q2: 'C', q3: 'C' },
    qMap
  );
  assert.equal(summary.totalQuestions, 4);
  assert.equal(summary.correctCount, 2);
  assert.equal(summary.incorrectCount, 1);
  assert.equal(summary.unansweredCount, 1);
  assert.equal(summary.scorePercent, 50);
  assert.deepEqual(summary.wrongQuestionIds, ['q2', 'q4']);
});

test('classifyVerificationStatus highlights disagreements and respects final confirmation', () => {
  assert.equal(classifyVerificationStatus('A', 'C', '', 'high'), 'disagreement');
  assert.equal(classifyVerificationStatus('', 'B', '', 'uncertain'), 'disagreement');
  assert.equal(classifyVerificationStatus('A', 'C', 'A', 'high'), 'verified');
  assert.equal(classifyVerificationStatus('', '', '', 'none'), 'pending');
});

test('detectFileKind maps supported extensions and mime types', () => {
  assert.equal(detectFileKind('imtihon.PDF'), 'pdf');
  assert.equal(detectFileKind('savollar.docx'), 'docx');
  assert.equal(detectFileKind('test.pptx'), 'pptx');
  assert.equal(detectFileKind('konspekt.txt'), 'txt');
  assert.equal(detectFileKind('scan.jpeg'), 'jpg');
  assert.equal(detectFileKind('page.png'), 'png');
  assert.equal(detectFileKind('archive.zip'), 'other');
});

test('formatDurationUz and formatFileSize format cleanly', () => {
  assert.equal(formatDurationUz(65), '01:05');
  assert.equal(formatDurationUz(3661), '01:01:01');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
});

test('countVerifiedQuestions counts only non-empty final answers', () => {
  assert.equal(
    countVerifiedQuestions([
      { finalAnswerId: 'A' },
      { finalAnswerId: '' },
      { finalAnswerId: '  ' },
      { finalAnswerId: 'D' },
    ]),
    2
  );
});
