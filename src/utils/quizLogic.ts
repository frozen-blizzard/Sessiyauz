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

export interface AnswerKeyProgress {
  totalQuestions: number;
  identifiedCount: number;
  missingCount: number;
  progressPercent: number;
  missingQuestionIds: string[];
  missingQuestionNumbers: number[];
  pendingAiSuggestionCount: number;
  disagreementCount: number;
  uncertainCount: number;
}

/**
 * Computes live progress and missing answer key metrics for the Answer Key Selection workflow.
 */
export function getAnswerKeyProgress(
  questions: readonly Pick<
    QuestionItem,
    'id' | 'number' | 'finalAnswerId' | 'originalAnswerId' | 'aiSuggestedAnswerId' | 'aiConfidence'
  >[]
): AnswerKeyProgress {
  let identifiedCount = 0;
  let pendingAiSuggestionCount = 0;
  let disagreementCount = 0;
  let uncertainCount = 0;
  const missingQuestionIds: string[] = [];
  const missingQuestionNumbers: number[] = [];

  for (const q of questions) {
    const hasFinal = Boolean(q.finalAnswerId && q.finalAnswerId.trim().length > 0);
    const hasAi = Boolean(q.aiSuggestedAnswerId && q.aiSuggestedAnswerId.trim().length > 0);
    const hasOrig = Boolean(q.originalAnswerId && q.originalAnswerId.trim().length > 0);

    if (hasFinal) {
      identifiedCount += 1;
    } else {
      missingQuestionIds.push(q.id);
      missingQuestionNumbers.push(q.number);
      if (hasAi) {
        pendingAiSuggestionCount += 1;
      }
    }

    if (
      hasOrig &&
      hasAi &&
      q.originalAnswerId.trim().toUpperCase() !== q.aiSuggestedAnswerId.trim().toUpperCase()
    ) {
      disagreementCount += 1;
    }

    if (q.aiConfidence === 'uncertain') {
      uncertainCount += 1;
    }
  }

  const totalQuestions = questions.length;
  const missingCount = missingQuestionIds.length;
  const progressPercent =
    totalQuestions === 0 ? 0 : Math.round((identifiedCount / totalQuestions) * 100);

  return {
    totalQuestions,
    identifiedCount,
    missingCount,
    progressPercent,
    missingQuestionIds,
    missingQuestionNumbers,
    pendingAiSuggestionCount,
    disagreementCount,
    uncertainCount,
  };
}

export interface AiSuggestionInput {
  id: string;
  aiSuggestedAnswerId: string;
  aiConfidence: AiConfidence;
  aiExplanation: string;
}

/**
 * Splits large question banks (e.g. 200 questions) into safe server-sized batches.
 */
export function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

/**
 * AI Auto Mode merge: assigns AI answers ONLY to questions without a user-confirmed
 * finalAnswerId. Never silently overwrites existing user-confirmed answers or originalAnswerId.
 */
export function applyAiAutoAnswersSafely(
  questions: readonly QuestionItem[],
  suggestions: readonly AiSuggestionInput[],
  timestampIso: string
): {
  questions: QuestionItem[];
  autoFilledCount: number;
  preservedConfirmedCount: number;
  stillMissingCount: number;
} {
  const suggestionMap = new Map(suggestions.map((s) => [s.id, s]));
  let autoFilledCount = 0;
  let preservedConfirmedCount = 0;

  const updated = questions.map((q) => {
    const hasConfirmed = Boolean(q.finalAnswerId && q.finalAnswerId.trim().length > 0);
    const sug = suggestionMap.get(q.id);

    if (hasConfirmed) {
      preservedConfirmedCount += 1;
      if (!sug) return q;
      return {
        ...q,
        aiSuggestedAnswerId: sug.aiSuggestedAnswerId || q.aiSuggestedAnswerId,
        aiConfidence: sug.aiConfidence,
        aiExplanation: sug.aiExplanation || q.aiExplanation,
      };
    }

    if (!sug) return q;

    const validAi = Boolean(sug.aiSuggestedAnswerId && sug.aiSuggestedAnswerId.trim().length > 0);
    const validOption = validAi
      ? q.options.some((o) => o.id.toUpperCase() === sug.aiSuggestedAnswerId.trim().toUpperCase())
      : false;

    const finalAnswerId =
      validOption && sug.aiConfidence !== 'uncertain'
        ? sug.aiSuggestedAnswerId.trim().toUpperCase()
        : '';
    if (finalAnswerId) {
      autoFilledCount += 1;
    }

    return {
      ...q,
      aiSuggestedAnswerId: validOption ? sug.aiSuggestedAnswerId.trim().toUpperCase() : '',
      aiConfidence: sug.aiConfidence,
      aiExplanation: sug.aiExplanation,
      finalAnswerId,
      verificationStatus: classifyVerificationStatus(
        q.originalAnswerId,
        validOption ? sug.aiSuggestedAnswerId : '',
        finalAnswerId,
        sug.aiConfidence
      ),
      updatedAt: timestampIso,
    };
  });

  const stillMissingCount = updated.filter(
    (q) => !q.finalAnswerId || q.finalAnswerId.trim().length === 0
  ).length;

  return {
    questions: updated,
    autoFilledCount,
    preservedConfirmedCount,
    stillMissingCount,
  };
}

/**
 * AI Assisted Mode merge: stores AI suggestions & explanations for review without
 * overwriting finalAnswerId or originalAnswerId. User explicitly accepts, rejects, or edits.
 */
export function applyAiAssistedSuggestionsSafely(
  questions: readonly QuestionItem[],
  suggestions: readonly AiSuggestionInput[],
  timestampIso: string
): {
  questions: QuestionItem[];
  suggestedCount: number;
  preservedConfirmedCount: number;
} {
  const suggestionMap = new Map(suggestions.map((s) => [s.id, s]));
  let suggestedCount = 0;
  let preservedConfirmedCount = 0;

  const updated = questions.map((q) => {
    const hasConfirmed = Boolean(q.finalAnswerId && q.finalAnswerId.trim().length > 0);
    if (hasConfirmed) {
      preservedConfirmedCount += 1;
    }
    const sug = suggestionMap.get(q.id);
    if (!sug) return q;

    const normalizedAi = (sug.aiSuggestedAnswerId || '').trim().toUpperCase();
    const validOption = normalizedAi
      ? q.options.some((o) => o.id.toUpperCase() === normalizedAi)
      : false;
    if (validOption) {
      suggestedCount += 1;
    }

    return {
      ...q,
      aiSuggestedAnswerId: validOption ? normalizedAi : '',
      aiConfidence: sug.aiConfidence,
      aiExplanation: sug.aiExplanation,
      verificationStatus: classifyVerificationStatus(
        q.originalAnswerId,
        validOption ? normalizedAi : '',
        q.finalAnswerId,
        sug.aiConfidence
      ),
      updatedAt: hasConfirmed ? q.updatedAt : timestampIso,
    };
  });

  return {
    questions: updated,
    suggestedCount,
    preservedConfirmedCount,
  };
}

export interface MappedAuthError {
  kind: 'cancelled' | 'account_exists' | 'popup_blocked' | 'config' | 'error';
  message: string;
}

export function mapAuthErrorToUzbek(errorCodeOrMessage: string): MappedAuthError {
  const text = errorCodeOrMessage || '';

  if (text.includes('popup-closed-by-user') || text.includes('cancelled-popup-request')) {
    return {
      kind: 'cancelled',
      message: 'Kirish oynasi yopildi. Istagan vaqtda qayta urinib ko‘rishingiz mumkin.',
    };
  }
  if (text.includes('account-exists-with-different-credential')) {
    return {
      kind: 'account_exists',
      message:
        'Bu elektron pochta manzili bilan parolli akkaunt mavjud. Google akkauntingizni bog‘lash uchun parolingizni kiriting.',
    };
  }
  if (text.includes('popup-blocked')) {
    return {
      kind: 'popup_blocked',
      message:
        'Brauzer qalqib chiquvchi oynani blokladi. Sahifa orqali yo‘naltirish (redirect) ishlatilmoqda yoki ruxsat berib qayta urining.',
    };
  }
  if (text.includes('operation-not-allowed')) {
    return {
      kind: 'config',
      message:
        'Bu kirish usuli Firebase Console’da hali yoqilmagan. Authentication → Sign-in method bo‘limidan Email/Password provayderini yoqing yoki Google bilan davom eting.',
    };
  }
  if (text.includes('email-already-in-use')) {
    return {
      kind: 'error',
      message:
        'Bu elektron pochta bilan akkaunt allaqachon ro‘yxatdan o‘tgan. “Kirish” bo‘limidan kiring yoki Google bilan davom eting.',
    };
  }
  if (text.includes('invalid-credential') || text.includes('wrong-password') || text.includes('user-not-found')) {
    return {
      kind: 'error',
      message: 'Elektron pochta yoki parol noto‘g‘ri. Ma’lumotlarni tekshirib qayta urining.',
    };
  }
  if (text.includes('weak-password')) {
    return {
      kind: 'error',
      message: 'Parol juda qisqa. Kamida 6 ta belgi kiriting.',
    };
  }
  if (text.includes('invalid-email')) {
    return {
      kind: 'error',
      message: 'Elektron pochta manzili noto‘g‘ri formatda kiritilgan.',
    };
  }
  if (text.includes('too-many-requests')) {
    return {
      kind: 'error',
      message: 'Juda ko‘p urinish qilindi. Birozdan so‘ng qayta urinib ko‘ring.',
    };
  }
  if (text.includes('network-request-failed')) {
    return {
      kind: 'error',
      message: 'Internet aloqasi uzildi. Aloqani tekshirib qayta urinib ko‘ring.',
    };
  }
  if (text.includes('unauthorized-domain')) {
    return {
      kind: 'config',
      message:
        'Ushbu domen Firebase Authentication’da ruxsat berilgan domenlar ro‘yxatiga qo‘shilmagan.',
    };
  }
  return {
    kind: 'error',
    message: 'Kirishda xatolik yuz berdi. Iltimos, qayta urinib ko‘ring.',
  };
}

/**
 * Splits extracted document text into safe chunks without dropping characters,
 * preferring paragraph or numbered-question boundaries.
 */
export function splitTextIntoExtractionChunks(text: string, maxChars = 14000): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const safeMax = Math.max(500, Math.floor(maxChars));
  if (normalized.length <= safeMax) return [normalized];

  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < normalized.length) {
    const remaining = normalized.length - cursor;
    if (remaining <= safeMax) {
      const tail = normalized.slice(cursor).trim();
      if (tail) chunks.push(tail);
      break;
    }

    const windowText = normalized.slice(cursor, cursor + safeMax);
    const minBreak = Math.floor(safeMax * 0.55);

    // Prefer blank-line boundary, then new numbered question, then single newline, then space.
    let splitIdx = windowText.lastIndexOf('\n\n');
    if (splitIdx < minBreak) {
      const numberedMatch = Array.from(windowText.matchAll(/\n(?=\d{1,4}[.)]\s)/g));
      const lastNumbered = numberedMatch.length > 0 ? numberedMatch[numberedMatch.length - 1].index : -1;
      if (typeof lastNumbered === 'number' && lastNumbered >= minBreak) {
        splitIdx = lastNumbered;
      }
    }
    if (splitIdx < minBreak) {
      splitIdx = windowText.lastIndexOf('\n');
    }
    if (splitIdx < minBreak) {
      splitIdx = windowText.lastIndexOf(' ');
    }
    if (splitIdx < minBreak) {
      splitIdx = safeMax;
    }

    const chunk = normalized.slice(cursor, cursor + splitIdx).trim();
    if (chunk) chunks.push(chunk);
    cursor += splitIdx;
    while (cursor < normalized.length && /\s/.test(normalized[cursor])) {
      cursor += 1;
    }
  }

  return chunks;
}

/**
 * Returns only questions whose editable fields differ from the previous snapshot,
 * avoiding unnecessary Firestore write quota usage when editing a few items in a 200-question set.
 */
export function diffChangedQuestions(
  previous: readonly QuestionItem[],
  next: readonly QuestionItem[]
): QuestionItem[] {
  const prevMap = new Map(previous.map((q) => [q.id, q]));
  const changed: QuestionItem[] = [];

  for (const item of next) {
    const prev = prevMap.get(item.id);
    if (!prev) {
      changed.push(item);
      continue;
    }
    const optionsChanged =
      prev.options.length !== item.options.length ||
      prev.options.some(
        (opt, idx) => opt.id !== item.options[idx]?.id || opt.text !== item.options[idx]?.text
      );
    if (
      prev.text !== item.text ||
      optionsChanged ||
      prev.difficulty !== item.difficulty ||
      prev.aiSuggestedAnswerId !== item.aiSuggestedAnswerId ||
      prev.aiConfidence !== item.aiConfidence ||
      prev.aiExplanation !== item.aiExplanation ||
      prev.finalAnswerId !== item.finalAnswerId ||
      prev.verificationStatus !== item.verificationStatus ||
      prev.explanation !== item.explanation
    ) {
      changed.push(item);
    }
  }

  return changed;
}
