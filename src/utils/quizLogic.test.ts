import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAiAssistedSuggestionsSafely,
  applyAiAutoAnswersSafely,
  calculateTestScore,
  chunkArray,
  classifyVerificationStatus,
  countVerifiedQuestions,
  detectFileKind,
  diffChangedQuestions,
  formatDurationUz,
  formatFileSize,
  getAnswerKeyProgress,
  getDisplayOptionsForQuestion,
  mapAuthErrorToUzbek,
  selectQuestionIdsForTest,
  shuffleWithSeed,
  splitTextIntoExtractionChunks,
} from './quizLogic';
import type { QuestionItem } from '../types/models';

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

function makeQuestion(id: string, number: number, finalAnswerId = '', originalAnswerId = ''): QuestionItem {
  return {
    id,
    ownerId: 'u1',
    docId: 'd1',
    number,
    text: `Savol ${number}`,
    options: [
      { id: 'A', text: 'Variant A' },
      { id: 'B', text: 'Variant B' },
      { id: 'C', text: 'Variant C' },
      { id: 'D', text: 'Variant D' },
    ],
    source: 'document',
    difficulty: 'unspecified',
    originalAnswerId,
    aiSuggestedAnswerId: '',
    aiConfidence: 'none',
    aiExplanation: '',
    finalAnswerId,
    verificationStatus: finalAnswerId ? 'verified' : 'pending',
    explanation: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

test('getAnswerKeyProgress detects 190/200 identified and 10 missing', () => {
  const qs = Array.from({ length: 200 }, (_, i) =>
    makeQuestion(`q${i + 1}`, i + 1, i < 190 ? 'A' : '')
  );
  const progress = getAnswerKeyProgress(qs);
  assert.equal(progress.totalQuestions, 200);
  assert.equal(progress.identifiedCount, 190);
  assert.equal(progress.missingCount, 10);
  assert.equal(progress.progressPercent, 95);
  assert.equal(progress.missingQuestionNumbers[0], 191);
  assert.equal(progress.missingQuestionNumbers[9], 200);
});

test('chunkArray splits 200 items into 8 batches of 25', () => {
  const arr = Array.from({ length: 200 }, (_, i) => i);
  const chunks = chunkArray(arr, 25);
  assert.equal(chunks.length, 8);
  assert.equal(chunks[0].length, 25);
  assert.equal(chunks[7].length, 25);
});

test('applyAiAutoAnswersSafely never overwrites user-confirmed answers or originalAnswerId', () => {
  const qs = [
    makeQuestion('q1', 1, 'A', 'A'),
    makeQuestion('q2', 2, '', 'C'),
  ];
  const res = applyAiAutoAnswersSafely(
    qs,
    [
      { id: 'q1', aiSuggestedAnswerId: 'D', aiConfidence: 'high', aiExplanation: 'Override attempt' },
      { id: 'q2', aiSuggestedAnswerId: 'B', aiConfidence: 'high', aiExplanation: 'Auto filled' },
    ],
    '2026-01-02T00:00:00.000Z'
  );
  assert.equal(res.preservedConfirmedCount, 1);
  assert.equal(res.autoFilledCount, 1);
  assert.equal(res.stillMissingCount, 0);
  assert.equal(res.questions[0].finalAnswerId, 'A');
  assert.equal(res.questions[0].originalAnswerId, 'A');
  assert.equal(res.questions[1].finalAnswerId, 'B');
  assert.equal(res.questions[1].originalAnswerId, 'C');
});

test('applyAiAssistedSuggestionsSafely leaves finalAnswerId untouched for user acceptance', () => {
  const qs = [makeQuestion('q1', 1, 'A'), makeQuestion('q2', 2, '')];
  const res = applyAiAssistedSuggestionsSafely(
    qs,
    [
      { id: 'q1', aiSuggestedAnswerId: 'C', aiConfidence: 'high', aiExplanation: 'Tip' },
      { id: 'q2', aiSuggestedAnswerId: 'D', aiConfidence: 'uncertain', aiExplanation: 'Maybe D' },
    ],
    '2026-01-02T00:00:00.000Z'
  );
  assert.equal(res.preservedConfirmedCount, 1);
  assert.equal(res.suggestedCount, 2);
  assert.equal(res.questions[0].finalAnswerId, 'A');
  assert.equal(res.questions[1].finalAnswerId, '');
  assert.equal(res.questions[1].aiSuggestedAnswerId, 'D');
  assert.equal(res.questions[1].verificationStatus, 'disagreement');
});

test('mapAuthErrorToUzbek classifies cancelled, account-exists, popup-blocked, and config errors', () => {
  assert.equal(mapAuthErrorToUzbek('auth/popup-closed-by-user').kind, 'cancelled');
  assert.equal(mapAuthErrorToUzbek('auth/account-exists-with-different-credential').kind, 'account_exists');
  assert.equal(mapAuthErrorToUzbek('auth/popup-blocked').kind, 'popup_blocked');
  assert.equal(mapAuthErrorToUzbek('auth/operation-not-allowed').kind, 'config');
  assert.equal(mapAuthErrorToUzbek('auth/invalid-credential').kind, 'error');
});

test('applyAiAutoAnswersSafely leaves finalAnswerId empty when AI confidence is uncertain', () => {
  const qs = [makeQuestion('q1', 1, ''), makeQuestion('q2', 2, '')];
  const res = applyAiAutoAnswersSafely(
    qs,
    [
      { id: 'q1', aiSuggestedAnswerId: 'B', aiConfidence: 'uncertain', aiExplanation: 'Shubhali' },
      { id: 'q2', aiSuggestedAnswerId: 'C', aiConfidence: 'medium', aiExplanation: 'O‘rtacha ishonch' },
    ],
    '2026-01-02T00:00:00.000Z'
  );
  assert.equal(res.autoFilledCount, 1);
  assert.equal(res.stillMissingCount, 1);
  assert.equal(res.questions[0].finalAnswerId, '');
  assert.equal(res.questions[0].aiSuggestedAnswerId, 'B');
  assert.equal(res.questions[0].verificationStatus, 'disagreement');
  assert.equal(res.questions[1].finalAnswerId, 'C');
});

test('splitTextIntoExtractionChunks preserves content and respects maxChars', () => {
  const blocks = Array.from({ length: 40 }, (_, i) => `${i + 1}. Savol matni ${'x'.repeat(80)}\nA) Bir\nB) Ikki`);
  const fullText = blocks.join('\n\n');
  const chunks = splitTextIntoExtractionChunks(fullText, 1200);
  assert.ok(chunks.length >= 3);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 1200);
  }
  assert.ok(chunks.join('\n\n').includes('1. Savol matni'));
  assert.ok(chunks.join('\n\n').includes('40. Savol matni'));
});

test('diffChangedQuestions returns only modified questions', () => {
  const q1 = makeQuestion('q1', 1, 'A');
  const q2 = makeQuestion('q2', 2, 'B');
  const q3 = makeQuestion('q3', 3, '');
  const updated = [
    q1,
    { ...q2 },
    { ...q3, finalAnswerId: 'C', verificationStatus: 'verified' as const },
  ];
  const diff = diffChangedQuestions([q1, q2, q3], updated);
  assert.equal(diff.length, 1);
  assert.equal(diff[0].id, 'q3');
});

