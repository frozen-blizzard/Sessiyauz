import { auth, getCurrentIdToken } from './firebase';
import type {
  AiSuggestionItem,
  ExtractionApiResponse,
  FileKind,
  QuestionDifficulty,
  QuestionItem,
} from '../types/models';
import { chunkArray } from '../utils/quizLogic';

const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || ''
).replace(/\/+$/, '');

const DEFAULT_TIMEOUT_MS = 90_000;
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

export class AuthRequiredForAiError extends Error {
  code: 'AUTH_REQUIRED' | 'EMAIL_NOT_VERIFIED';

  constructor(code: 'AUTH_REQUIRED' | 'EMAIL_NOT_VERIFIED', message: string) {
    super(message);
    this.name = 'AuthRequiredForAiError';
    this.code = code;
  }
}

export class PartialAiBatchError extends Error {
  completedSuggestions: AiSuggestionItem[];
  failedAtIndex: number;
  totalQuestions: number;
  causeError: unknown;

  constructor(
    message: string,
    completedSuggestions: AiSuggestionItem[],
    failedAtIndex: number,
    totalQuestions: number,
    causeError: unknown
  ) {
    super(message);
    this.name = 'PartialAiBatchError';
    this.completedSuggestions = completedSuggestions;
    this.failedAtIndex = failedAtIndex;
    this.totalQuestions = totalQuestions;
    this.causeError = causeError;
  }
}

function buildApiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

async function requireAuthHeaders(extraHeaders?: Record<string, string>): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new AuthRequiredForAiError(
      'AUTH_REQUIRED',
      'AI tahlilidan foydalanish uchun Google yoki tasdiqlangan elektron pochta orqali tizimga kiring. Mehmon rejimida qo‘lda test tuzish va mashq qilish to‘liq ishlaydi.'
    );
  }
  if (!user.emailVerified) {
    throw new AuthRequiredForAiError(
      'EMAIL_NOT_VERIFIED',
      'AI funksiyalaridan foydalanish uchun elektron pochtangizni tasdiqlang yoki Google orqali kiring.'
    );
  }
  const token = await getCurrentIdToken(false);
  if (!token) {
    throw new AuthRequiredForAiError(
      'AUTH_REQUIRED',
      'Sessiya muddati tugagan. Iltimos, tizimga qayta kiring.'
    );
  }
  return {
    ...(extraHeaders || {}),
    Authorization: `Bearer ${token}`,
  };
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeoutAndRetry(
  url: string,
  init: RequestInit,
  options?: { timeoutMs?: number; maxRetries?: number }
): Promise<Response> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options?.maxRetries ?? 2;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (RETRYABLE_STATUSES.has(response.status) && attempt < maxRetries) {
        const retryAfter = Number(response.headers.get('retry-after') || '0');
        const delayMs = retryAfter > 0 ? Math.min(retryAfter * 1000, 10_000) : 1200 * Math.pow(2, attempt);
        await wait(delayMs);
        continue;
      }

      return response;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (attempt < maxRetries && !isAbort) {
        await wait(1200 * Math.pow(2, attempt));
        continue;
      }
      if (isAbort) {
        throw new Error('Server javobi belgilangan vaqt ichida kelmadi. Iltimos, qayta urinib ko‘ring.');
      }
      throw new Error('Server bilan aloqa uzildi. Internet aloqasini tekshirib qayta urining.');
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('So‘rovni bajarishda xatolik yuz berdi.');
}

async function mapAuthStatusError(response: Response, fallback: string): Promise<Error> {
  const message = await readErrorMessage(response, fallback);
  if (response.status === 401) {
    return new AuthRequiredForAiError('AUTH_REQUIRED', message);
  }
  if (response.status === 403 && message.toLowerCase().includes('tasdiq')) {
    return new AuthRequiredForAiError('EMAIL_NOT_VERIFIED', message);
  }
  return new Error(message);
}

export interface ApiHealthResponse {
  status: string;
  aiConfigured: boolean;
  authConfigured: boolean;
  authRequired: boolean;
  maxUploadMb: number;
  model: string;
}

export async function fetchApiHealth(): Promise<ApiHealthResponse> {
  const response = await fetchWithTimeoutAndRetry(
    buildApiUrl('/api/health'),
    { method: 'GET' },
    { timeoutMs: 10_000, maxRetries: 1 }
  );
  if (!response.ok) {
    throw new Error('Server holatini tekshirib bo‘lmadi.');
  }
  return (await response.json()) as ApiHealthResponse;
}

export async function extractDocumentFile(file: File): Promise<ExtractionApiResponse> {
  const headers = await requireAuthHeaders();
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetchWithTimeoutAndRetry(buildApiUrl('/api/documents/extract'), {
    method: 'POST',
    headers,
    body: formData,
  });

  if (!response.ok) {
    throw await mapAuthStatusError(response, 'Faylni qayta ishlashda xatolik yuz berdi.');
  }

  return (await response.json()) as ExtractionApiResponse;
}

export async function extractDocumentTextChunk(params: {
  fileName: string;
  fileType: FileKind;
  fileSize: number;
  text: string;
  chunkIndex: number;
  totalChunks: number;
}): Promise<ExtractionApiResponse> {
  const headers = await requireAuthHeaders({ 'Content-Type': 'application/json' });
  const response = await fetchWithTimeoutAndRetry(buildApiUrl('/api/documents/extract-text'), {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    throw await mapAuthStatusError(response, 'Hujjat qismini tahlil qilishda xatolik yuz berdi.');
  }

  return (await response.json()) as ExtractionApiResponse;
}

export async function requestAiSuggestions(
  questions: Pick<QuestionItem, 'id' | 'text' | 'options'>[],
  mode: 'suggest' | 'compare',
  options?: {
    batchSize?: number;
    onProgress?: (completed: number, total: number) => void;
    onBatchComplete?: (
      batchSuggestions: AiSuggestionItem[],
      completed: number,
      total: number
    ) => Promise<void> | void;
    sourceContext?: string;
  }
): Promise<AiSuggestionItem[]> {
  const endpoint = mode === 'compare' ? '/api/ai/compare-answers' : '/api/ai/suggest-answers';
  const batchSize = Math.min(25, Math.max(1, options?.batchSize ?? 25));
  const batches = chunkArray(questions, batchSize);
  const collected: AiSuggestionItem[] = [];
  let completed = 0;

  for (const batch of batches) {
    try {
      const headers = await requireAuthHeaders({ 'Content-Type': 'application/json' });
      const response = await fetchWithTimeoutAndRetry(buildApiUrl(endpoint), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          questions: batch.map((q) => ({
            id: q.id,
            text: q.text,
            options: q.options,
          })),
          ...(options?.sourceContext ? { sourceContext: options.sourceContext } : {}),
        }),
      });

      if (!response.ok) {
        throw await mapAuthStatusError(response, 'AI tahlilini bajarib bo‘lmadi.');
      }

      const data = (await response.json()) as { suggestions?: AiSuggestionItem[] };
      const batchSuggestions = data.suggestions ?? [];
      collected.push(...batchSuggestions);
      completed += batch.length;
      if (options?.onBatchComplete) {
        await options.onBatchComplete(batchSuggestions, completed, questions.length);
      }
      options?.onProgress?.(completed, questions.length);
    } catch (err) {
      if (err instanceof AuthRequiredForAiError) {
        throw err;
      }
      if (collected.length > 0) {
        const msg = err instanceof Error ? err.message : 'AI tahlili vaqtincha to‘xtadi.';
        throw new PartialAiBatchError(
          `${completed} / ${questions.length} ta savol tahlil qilindi va saqlandi. Qolgan qismini davom ettirishingiz mumkin. (${msg})`,
          collected,
          completed,
          questions.length,
          err
        );
      }
      throw err;
    }
  }

  return collected;
}

export interface GeneratedQuestionDto {
  text: string;
  options: Array<{ id: string; text: string }>;
  aiSuggestedAnswerId: string;
  aiConfidence: 'high' | 'medium' | 'uncertain';
  aiExplanation: string;
}

export async function requestAdditionalAiQuestions(params: {
  subject: string;
  sourceText: string;
  count: number;
  difficulty: Exclude<QuestionDifficulty, 'unspecified'>;
}): Promise<GeneratedQuestionDto[]> {
  const headers = await requireAuthHeaders({ 'Content-Type': 'application/json' });
  const response = await fetchWithTimeoutAndRetry(buildApiUrl('/api/ai/generate-questions'), {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    throw await mapAuthStatusError(response, 'Qo‘shimcha savollarni yaratib bo‘lmadi.');
  }

  const data = (await response.json()) as { questions?: GeneratedQuestionDto[] };
  return data.questions ?? [];
}
