export type SupportedLanguage = 'uz' | 'ru' | 'en';
export type PlanTier = 'free' | 'premium';
export type FileKind = 'pdf' | 'docx' | 'txt' | 'pptx' | 'jpg' | 'png' | 'other';
export type VerificationMode = 'unset' | 'manual' | 'ai_suggest' | 'ai_compare';
export type DocumentStatus = 'uploaded' | 'extracted' | 'verifying' | 'verified' | 'error';
export type QuestionSource = 'document' | 'ai_generated';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard' | 'unspecified';
export type AiConfidence = 'high' | 'medium' | 'uncertain' | 'none';
export type VerificationStatus = 'pending' | 'verified' | 'disagreement';
export type TestMode = 'practice' | 'exam';
export type TestStatus = 'ready' | 'in_progress' | 'completed';
export type AttemptStatus = 'in_progress' | 'completed';

export type AppPage =
  | 'landing'
  | 'auth'
  | 'dashboard'
  | 'upload'
  | 'processing'
  | 'verify'
  | 'configure'
  | 'test'
  | 'results'
  | 'library'
  | 'profile';

export interface QuestionOption {
  id: string; // e.g., 'A', 'B', 'C', 'D'
  text: string;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  university: string;
  faculty: string;
  course: string;
  language: SupportedLanguage;
  plan: PlanTier;
  aiUsedThisMonth: number;
  aiMonthlyLimit: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudyDocument {
  id: string;
  ownerId: string;
  fileName: string;
  fileType: FileKind;
  fileSize: number;
  subject: string;
  rawTextExcerpt: string;
  questionCount: number;
  verifiedCount: number;
  hasOriginalAnswerKey: boolean;
  verificationMode: VerificationMode;
  status: DocumentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionItem {
  id: string;
  ownerId: string;
  docId: string;
  number: number;
  text: string;
  options: QuestionOption[];
  source: QuestionSource;
  difficulty: QuestionDifficulty;
  originalAnswerId: string;
  aiSuggestedAnswerId: string;
  aiConfidence: AiConfidence;
  aiExplanation: string;
  finalAnswerId: string;
  verificationStatus: VerificationStatus;
  explanation: string;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedTest {
  id: string;
  ownerId: string;
  docId: string;
  title: string;
  subject: string;
  questionCount: number;
  timeLimitMinutes: number;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  mode: TestMode;
  status: TestStatus;
  lastScorePercent: number;
  attemptCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TestAttempt {
  id: string;
  ownerId: string;
  testId: string;
  docId: string;
  testTitle: string;
  subject: string;
  mode: TestMode;
  questionIds: string[];
  answers: Record<string, string>;
  optionOrderSeed: number;
  randomizeOptions: boolean;
  currentIndex: number;
  timeLimitSeconds: number;
  remainingSeconds: number;
  timeSpentSeconds: number;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  scorePercent: number;
  status: AttemptStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedQuestionPayload {
  number: number;
  text: string;
  options: QuestionOption[];
  originalAnswerId: string;
  explanation: string;
}

export interface ExtractionApiResponse {
  fileName: string;
  fileType: FileKind;
  fileSize: number;
  rawTextExcerpt: string;
  hasOriginalAnswerKey: boolean;
  warnings: string[];
  questions: ExtractedQuestionPayload[];
}

export interface AiSuggestionItem {
  id: string;
  aiSuggestedAnswerId: string;
  aiConfidence: AiConfidence;
  aiExplanation: string;
}

export interface PlanBlueprint {
  id: PlanTier;
  name: string;
  description: string;
  monthlyAiQuota: number;
  maxFileSizeMb: number;
  futurePriceLabel: string;
  features: string[];
}
