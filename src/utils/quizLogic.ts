import type {
  AiConfidence,
  FileKind,
  QuestionItem,
  QuestionOption,
  VerificationStatus,
} from '../types/models';

/**
 * Deterministic seeded PRNG (Mulberry32) so randomized option/question orders
 * remain reproducible across reloads for a given attempt seed.
 */
export function createSeededRandom(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWithSeed<T>(items: readonly T[], seed: number): T[] {
  const result = items.slice();
  const rng = createSeededRandom(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

export function getDisplayOptionsForQuestion(
  question: Pick<QuestionItem, 'options' | 'number'>,
  randomizeOptions: boolean,
  attemptSeed: number
): QuestionOption[] {
  if (!randomizeOptions) {
    return question.options;
  }
  return shuffleWithSeed(question.options, attemptSeed + question.number * 31);
}

export function selectQuestionIdsForTest(
  questions: readonly Pick<QuestionItem, 'id' | 'finalAnswerId'>[],
  requestedCount: number,
  randomizeQuestions: boolean,
  seed: number,
  onlyVerified = true
): string[] {
  const pool = onlyVerified
    ? questions.filter((q) => Boolean(q.finalAnswerId && q.finalAnswerId.trim().length > 0))
    : [...questions];

  const ordered = randomizeQuestions ? shuffleWithSeed(pool, seed) : pool;
  const count = Math.max(0, Math.min(requestedCount, ordered.length));
  return ordered.slice(0, count).map((q) => q.id);
}

export interface ScoreSummary {
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  scorePercent: number;
  wrongQuestionIds: string[];
}

export function calculateTestScore(
  questionIds: readonly string[],
  answers: Record<string, string>,
  questionMap: Map<string, Pick<QuestionItem, 'id' | 'finalAnswerId'>>
): ScoreSummary {
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  const wrongQuestionIds: string[] = [];

  for (const id of questionIds) {
    const q = questionMap.get(id);
    const chosen = (answers[id] || '').trim();
    const expected = (q?.finalAnswerId || '').trim();

    if (!chosen) {
      unansweredCount += 1;
      wrongQuestionIds.push(id);
    } else if (expected && chosen.toUpperCase() === expected.toUpperCase()) {
      correctCount += 1;
    } else {
      incorrectCount += 1;
      wrongQuestionIds.push(id);
    }
  }

  const totalQuestions = questionIds.length;
  const scorePercent =
    totalQuestions === 0 ? 0 : Math.round((correctCount / totalQuestions) * 100);

  return {
    totalQuestions,
    correctCount,
    incorrectCount,
    unansweredCount,
    scorePercent,
    wrongQuestionIds,
  };
}

export function classifyVerificationStatus(
  originalAnswerId: string,
  aiSuggestedAnswerId: string,
  finalAnswerId: string,
  aiConfidence: AiConfidence
): VerificationStatus {
  const orig = originalAnswerId.trim().toUpperCase();
  const ai = aiSuggestedAnswerId.trim().toUpperCase();
  const final = finalAnswerId.trim().toUpperCase();

  if (final) {
    return 'verified';
  }
  if (orig && ai && orig !== ai) {
    return 'disagreement';
  }
  if (ai && aiConfidence === 'uncertain') {
    return 'disagreement';
  }
  return 'pending';
}

export function detectFileKind(fileName: string, mimeType = ''): FileKind {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') return 'pdf';
  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (
    lower.endsWith('.pptx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return 'pptx';
  }
  if (lower.endsWith('.txt') || mimeType.startsWith('text/plain')) return 'txt';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || mimeType === 'image/jpeg') return 'jpg';
  if (lower.endsWith('.png') || mimeType === 'image/png') return 'png';
  return 'other';
}

export function formatDurationUz(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateUz(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    const months = [
      'yanvar',
      'fevral',
      'mart',
      'aprel',
      'may',
      'iyun',
      'iyul',
      'avgust',
      'sentabr',
      'oktabr',
      'noyabr',
      'dekabr',
    ];
    return `${date.getDate()}-${months[date.getMonth()]} ${date.getFullYear()}`;
  } catch {
    return iso;
  }
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 100) || `id_${Date.now()}`;
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return sanitizeId(`${prefix}_${Date.now().toString(36)}_${rand}`);
}

export function countVerifiedQuestions(questions: readonly Pick<QuestionItem, 'finalAnswerId'>[]): number {
  return questions.filter((q) => Boolean(q.finalAnswerId && q.finalAnswerId.trim().length > 0)).length;
}

export function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return value.slice(0, maxLength);
}
