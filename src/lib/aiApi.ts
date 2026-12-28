import type {
  AiSuggestionItem,
  ExtractionApiResponse,
  QuestionDifficulty,
  QuestionItem,
} from '../types/models';

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export async function extractDocumentFile(file: File): Promise<ExtractionApiResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch('/api/documents/extract', {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Faylni qayta ishlashda xatolik yuz berdi.'));
  }

  return (await response.json()) as ExtractionApiResponse;
}

export async function requestAiSuggestions(
  questions: Pick<QuestionItem, 'id' | 'text' | 'options'>[],
  mode: 'suggest' | 'compare'
): Promise<AiSuggestionItem[]> {
  const endpoint = mode === 'compare' ? '/api/ai/compare-answers' : '/api/ai/suggest-answers';
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      questions: questions.map((q) => ({
        id: q.id,
        text: q.text,
        options: q.options,
      })),
    }),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'AI tahlilini bajarib bo‘lmadi.'));
  }

  const data = (await response.json()) as { suggestions?: AiSuggestionItem[] };
  return data.suggestions ?? [];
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
  const response = await fetch('/api/ai/generate-questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Qo‘shimcha savollarni yaratib bo‘lmadi.'));
  }

  const data = (await response.json()) as { questions?: GeneratedQuestionDto[] };
  return data.questions ?? [];
}
