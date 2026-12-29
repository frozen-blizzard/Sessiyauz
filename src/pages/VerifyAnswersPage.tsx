import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  GitCompare,
  HelpCircle,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AuthRequiredForAiError,
  PartialAiBatchError,
  requestAdditionalAiQuestions,
  requestAiSuggestions,
} from '../lib/aiApi';
import type {
  QuestionDifficulty,
  QuestionItem,
  StudyDocument,
  VerificationMode,
} from '../types/models';
import {
  applyAiAssistedSuggestionsSafely,
  applyAiAutoAnswersSafely,
  classifyVerificationStatus,
  generateId,
  getAnswerKeyProgress,
} from '../utils/quizLogic';

export type WorkflowMode = 'manual' | 'ai_auto' | 'ai_assisted';

interface VerifyAnswersPageProps {
  document: StudyDocument;
  questions: QuestionItem[];
  onSaveQuestions: (
    nextQuestions: QuestionItem[],
    verificationMode: VerificationMode,
    newAiQuestionsCount?: number
  ) => Promise<void>;
  onAppendQuestions: (newQuestions: QuestionItem[]) => Promise<void>;
  onProceedToConfigure: () => void;
  onIncrementAiUsage: () => Promise<void>;
  onRequestSignIn?: () => void;
}

const MODE_LABELS: Record<WorkflowMode, string> = {
  manual: 'Qo‘lda rejim',
  ai_auto: 'AI Avtomatik rejimi',
  ai_assisted: 'AI Yordamchi rejimi',
};

export function VerifyAnswersPage({
  document,
  questions,
  onSaveQuestions,
  onAppendQuestions,
  onProceedToConfigure,
  onIncrementAiUsage,
  onRequestSignIn,
}: VerifyAnswersPageProps) {
  const [items, setItems] = useState<QuestionItem[]>(questions);
  // Explicit 2-step gate: questions are NEVER shown before user chooses a mode.
  const [step, setStep] = useState<'select_mode' | 'review'>('select_mode');
  const [workflowMode, setWorkflowMode] = useState<WorkflowMode | null>(null);
  const [filter, setFilter] = useState<
    'all' | 'pending' | 'disagreement' | 'verified' | 'ai_generated'
  >('all');

  const [aiLoading, setAiLoading] = useState(false);
  const [aiProgress, setAiProgress] = useState<{ completed: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [resumeMode, setResumeMode] = useState<'ai_auto' | 'ai_assisted' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showMissingModal, setShowMissingModal] = useState(false);

  // Optional AI Question Generator drawer state
  const [showGenerator, setShowGenerator] = useState(false);
  const [genCount, setGenCount] = useState(3);
  const [genDifficulty, setGenDifficulty] =
    useState<Exclude<QuestionDifficulty, 'unspecified'>>('medium');
  const [genLoading, setGenLoading] = useState(false);
  const [draftAiQuestions, setDraftAiQuestions] = useState<QuestionItem[]>([]);

  useEffect(() => {
    setItems(questions);
  }, [questions]);

  useEffect(() => {
    if (!showMissingModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMissingModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showMissingModal]);

  const progress = useMemo(() => getAnswerKeyProgress(items), [items]);

  const toStorageMode = (mode: WorkflowMode | null): VerificationMode => {
    if (mode === 'ai_auto') return 'ai_suggest';
    if (mode === 'ai_assisted') {
      return document.hasOriginalAnswerKey ? 'ai_compare' : 'ai_suggest';
    }
    return 'manual';
  };

  const filteredItems = useMemo(() => {
    return items.filter((q) => {
      const hasFinal = Boolean(q.finalAnswerId && q.finalAnswerId.trim().length > 0);
      if (filter === 'all') return true;
      if (filter === 'pending') return !hasFinal;
      if (filter === 'disagreement') {
        const hasDiff =
          q.originalAnswerId &&
          q.aiSuggestedAnswerId &&
          q.originalAnswerId.toUpperCase() !== q.aiSuggestedAnswerId.toUpperCase();
        return Boolean(hasDiff) || q.aiConfidence === 'uncertain';
      }
      if (filter === 'verified') return hasFinal;
      if (filter === 'ai_generated') return q.source === 'ai_generated';
      return true;
    });
  }, [items, filter]);

  const handleChooseManualMode = () => {
    setWorkflowMode('manual');
    setStep('review');
    setFilter(progress.missingCount > 0 ? 'pending' : 'all');
    setError(null);
    setStatusMessage(
      progress.identifiedCount > 0
        ? `Qo‘lda rejim faollashtirildi. Oldindan tasdiqlangan ${progress.identifiedCount} ta javob saqlab qolindi.`
        : 'Qo‘lda rejim faollashtirildi. Har bir savol uchun to‘g‘ri javobni o‘zingiz tanlang.'
    );
  };

  const handleRunAiAuto = async (targetOnlyMissing: boolean) => {
    setError(null);
    setAuthNeeded(false);
    setResumeMode(null);
    setStatusMessage(null);
    setShowMissingModal(false);
    setWorkflowMode('ai_auto');
    setStep('review');

    const targets = items.filter(
      (q) => !q.finalAnswerId || q.finalAnswerId.trim().length === 0
    );
    void targetOnlyMissing;

    if (targets.length === 0) {
      setStatusMessage(
        'Barcha savollarning to‘g‘ri javobi allaqachon tasdiqlangan. Oldingi javoblar o‘zgartirilmadi.'
      );
      return;
    }

    setAiLoading(true);
    setAiProgress({ completed: 0, total: targets.length });
    let workingItems = items;

    try {
      const suggestions = await requestAiSuggestions(targets, 'suggest', {
        batchSize: 25,
        sourceContext: document.rawTextExcerpt || undefined,
        onProgress: (completed, total) => setAiProgress({ completed, total }),
        onBatchComplete: async (batchSuggestions) => {
          const partialMerged = applyAiAutoAnswersSafely(
            workingItems,
            batchSuggestions,
            new Date().toISOString()
          );
          workingItems = partialMerged.questions;
          setItems(workingItems);
          await onSaveQuestions(workingItems, 'ai_suggest');
        },
      });
      await onIncrementAiUsage();

      const merged = applyAiAutoAnswersSafely(workingItems, suggestions, new Date().toISOString());
      setItems(merged.questions);
      await onSaveQuestions(merged.questions, 'ai_suggest');

      const missingNote =
        merged.stillMissingCount > 0
          ? ` ${merged.stillMissingCount} ta savolni qo‘lda tekshirish kerak (jumladan shubhali AI natijalari).`
          : ' Barcha savollar to‘ldirildi.';
      const preservedNote =
        merged.preservedConfirmedCount > 0
          ? ` Avval tasdiqlangan ${merged.preservedConfirmedCount} ta javob saqlab qolindi.`
          : '';

      setStatusMessage(
        `AI Avtomatik rejimi yakunlandi: ${merged.autoFilledCount} ta savolga javob belgilandi.${preservedNote}${missingNote}`
      );
      if (merged.stillMissingCount > 0) {
        setFilter('pending');
      } else {
        setFilter('all');
      }
    } catch (err) {
      if (err instanceof AuthRequiredForAiError) {
        setAuthNeeded(true);
        setError(err.message);
      } else if (err instanceof PartialAiBatchError) {
        setResumeMode('ai_auto');
        setError(err.message);
        setFilter('pending');
      } else {
        setError(err instanceof Error ? err.message : 'AI tahlilida xatolik yuz berdi.');
      }
    } finally {
      setAiLoading(false);
      setAiProgress(null);
    }
  };

  const handleRunAiAssisted = async () => {
    setError(null);
    setAuthNeeded(false);
    setResumeMode(null);
    setStatusMessage(null);
    setWorkflowMode('ai_assisted');
    setStep('review');

    const storageMode: VerificationMode = document.hasOriginalAnswerKey
      ? 'ai_compare'
      : 'ai_suggest';

    // Analyze questions without confirmed answers OR without an AI suggestion yet.
    const targets = items.filter((q) => !q.finalAnswerId || !q.aiSuggestedAnswerId);
    if (targets.length === 0) {
      setStatusMessage(
        'Barcha savollar uchun AI takliflari mavjud. Oldindan tasdiqlangan javoblaringiz saqlab qolindi.'
      );
      return;
    }

    setAiLoading(true);
    setAiProgress({ completed: 0, total: targets.length });
    let workingItems = items;

    try {
      const suggestions = await requestAiSuggestions(
        targets,
        document.hasOriginalAnswerKey ? 'compare' : 'suggest',
        {
          batchSize: 25,
          sourceContext: document.rawTextExcerpt || undefined,
          onProgress: (completed, total) => setAiProgress({ completed, total }),
          onBatchComplete: async (batchSuggestions) => {
            const partialMerged = applyAiAssistedSuggestionsSafely(
              workingItems,
              batchSuggestions,
              new Date().toISOString()
            );
            workingItems = partialMerged.questions;
            setItems(workingItems);
            await onSaveQuestions(workingItems, storageMode);
          },
        }
      );
      await onIncrementAiUsage();

      const merged = applyAiAssistedSuggestionsSafely(
        workingItems,
        suggestions,
        new Date().toISOString()
      );
      setItems(merged.questions);
      await onSaveQuestions(merged.questions, storageMode);

      const nextProgress = getAnswerKeyProgress(merged.questions);
      const preservedNote =
        merged.preservedConfirmedCount > 0
          ? ` Avval tasdiqlangan ${merged.preservedConfirmedCount} ta javob o‘zgartirilmadi.`
          : '';
      setStatusMessage(
        `AI Yordamchi rejimi tayyor: ${merged.suggestedCount} ta savol uchun tavsiya berildi (${nextProgress.disagreementCount} ta tafovut, ${nextProgress.uncertainCount} ta shubhali). Har bir tavsiyani qabul qiling, rad eting yoki o‘zgartiring.${preservedNote}`
      );
      setFilter(nextProgress.missingCount > 0 ? 'pending' : 'all');
    } catch (err) {
      if (err instanceof AuthRequiredForAiError) {
        setAuthNeeded(true);
        setError(err.message);
      } else if (err instanceof PartialAiBatchError) {
        setResumeMode('ai_assisted');
        setError(err.message);
        setFilter('pending');
      } else {
        setError(err instanceof Error ? err.message : 'AI takliflarini olishda xatolik yuz berdi.');
      }
    } finally {
      setAiLoading(false);
      setAiProgress(null);
    }
  };

  const handleSetFinalAnswer = (questionId: string, optionId: string) => {
    setItems((prev) =>
      prev.map((q) =>
        q.id === questionId
          ? {
              ...q,
              finalAnswerId: optionId,
              verificationStatus: 'verified',
              updatedAt: new Date().toISOString(),
            }
          : q
      )
    );
  };

  const handleAcceptSuggestion = (questionId: string) => {
    setItems((prev) =>
      prev.map((q) => {
        if (q.id !== questionId || !q.aiSuggestedAnswerId) return q;
        return {
          ...q,
          finalAnswerId: q.aiSuggestedAnswerId,
          verificationStatus: 'verified',
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const handleRejectSuggestion = (questionId: string) => {
    setItems((prev) =>
      prev.map((q) => {
        if (q.id !== questionId) return q;
        return {
          ...q,
          aiSuggestedAnswerId: '',
          aiConfidence: 'none',
          aiExplanation: '',
          verificationStatus: classifyVerificationStatus(
            q.originalAnswerId,
            '',
            q.finalAnswerId,
            'none'
          ),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const handleAcceptConfidentAi = () => {
    setItems((prev) =>
      prev.map((q) => {
        if (q.finalAnswerId) return q;
        if (q.aiSuggestedAnswerId && q.aiConfidence === 'high') {
          return {
            ...q,
            finalAnswerId: q.aiSuggestedAnswerId,
            verificationStatus: 'verified',
            updatedAt: new Date().toISOString(),
          };
        }
        return q;
      })
    );
    setStatusMessage(
      'Faqat AI ishonchli deb belgilagan va javobi bo‘sh savollar qabul qilindi. Oldindan tasdiqlangan javoblar o‘zgartirilmadi.'
    );
  };

  const handleAcceptAllOriginals = () => {
    setItems((prev) =>
      prev.map((q) => {
        // Never silently overwrite user-confirmed answer keys
        if (q.finalAnswerId || !q.originalAnswerId) return q;
        return {
          ...q,
          finalAnswerId: q.originalAnswerId,
          verificationStatus: 'verified',
          updatedAt: new Date().toISOString(),
        };
      })
    );
    setStatusMessage(
      'Hujjatdagi mavjud asl javob kaliti hali belgilanmagan savollar uchun tanlandi.'
    );
  };

  const handleSave = async (proceedAfter: boolean) => {
    setError(null);
    setSaving(true);
    try {
      await onSaveQuestions(items, toStorageMode(workflowMode));
      setStatusMessage('Barcha tasdiqlangan javoblar saqlandi.');
      if (proceedAfter) {
        setShowMissingModal(false);
        onProceedToConfigure();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.');
    } finally {
      setSaving(false);
    }
  };

  const handleClickProceed = () => {
    if (progress.totalQuestions === 0) return;
    if (progress.missingCount > 0) {
      setShowMissingModal(true);
      return;
    }
    void handleSave(true);
  };

  const handleManualFillRemaining = () => {
    setShowMissingModal(false);
    setWorkflowMode('manual');
    setStep('review');
    setFilter('pending');
    setStatusMessage(
      `Qolgan ${progress.missingCount} ta savol ko‘rsatilmoqda. Har biridan to‘g‘ri javobni qo‘lda tanlang.`
    );
  };

  const handleGenerateExtra = async () => {
    setError(null);
    setGenLoading(true);
    try {
      const sourceText =
        document.rawTextExcerpt && document.rawTextExcerpt.trim().length >= 30
          ? document.rawTextExcerpt
          : items
              .map(
                (q) =>
                  `${q.number}. ${q.text} ${q.options.map((o) => `${o.id}) ${o.text}`).join(' ')}`
              )
              .join('\n');

      const generated = await requestAdditionalAiQuestions({
        subject: document.subject || 'Umumiy fan',
        sourceText,
        count: genCount,
        difficulty: genDifficulty,
      });
      await onIncrementAiUsage();

      const now = new Date().toISOString();
      const baseNum = items.length;
      const mapped: QuestionItem[] = generated.map((g, idx) => ({
        id: generateId('aiq'),
        ownerId: document.ownerId,
        docId: document.id,
        number: baseNum + idx + 1,
        text: g.text,
        options: g.options,
        source: 'ai_generated',
        difficulty: genDifficulty,
        originalAnswerId: '',
        aiSuggestedAnswerId: g.aiSuggestedAnswerId,
        aiConfidence: g.aiConfidence,
        aiExplanation: g.aiExplanation,
        finalAnswerId: '',
        verificationStatus: 'pending',
        explanation: g.aiExplanation,
        createdAt: now,
        updatedAt: now,
      }));
      setDraftAiQuestions(mapped);
    } catch (err) {
      if (err instanceof AuthRequiredForAiError) {
        setAuthNeeded(true);
      }
      setError(err instanceof Error ? err.message : 'AI savollar yaratib bo‘lmadi.');
    } finally {
      setGenLoading(false);
    }
  };

  const handleApproveDraftAi = async () => {
    if (draftAiQuestions.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const finalized = draftAiQuestions.map((q, idx) => ({
        ...q,
        number: items.length + idx + 1,
        verificationStatus: q.finalAnswerId ? ('verified' as const) : ('pending' as const),
      }));
      await onAppendQuestions(finalized);
      setItems((prev) => [...prev, ...finalized]);
      setDraftAiQuestions([]);
      setShowGenerator(false);
      setStatusMessage(`${finalized.length} ta AI yaratgan savol kutubxonaga qo‘shildi.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Savollarni qo‘shishda xatolik.');
    } finally {
      setSaving(false);
    }
  };

  const missingAnswerModal = showMissingModal ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#210B42]/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="missing-answers-title"
    >
      <div className="w-full max-w-lg bg-white border border-[#E5DDF5] rounded-3xl p-6 sm:p-7 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FEF7E0] text-[#B97706] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="missing-answers-title"
                className="font-display text-lg font-extrabold text-[#210B42]"
              >
                Belgilanmagan javoblar aniqlandi
              </h2>
              <p className="text-sm text-[#5A4C78] mt-1 leading-relaxed">
                {progress.identifiedCount} / {progress.totalQuestions} ta savolning to‘g‘ri
                javobi aniqlandi. Yana {progress.missingCount} ta savolga to‘g‘ri javob
                belgilanmagan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowMissingModal(false)}
            aria-label="Yopish"
            className="text-[#8373A5] hover:text-[#210B42] p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center tabular-nums">
          <div className="rounded-xl bg-[#FAF9FE] border border-[#EAE3F7] p-3">
            <p className="text-xs text-[#6B5D8A]">Jami savollar</p>
            <p className="font-display text-xl font-extrabold text-[#210B42] mt-0.5">
              {progress.totalQuestions}
            </p>
          </div>
          <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] p-3">
            <p className="text-xs text-[#166534]">Aniqlangan</p>
            <p className="font-display text-xl font-extrabold text-[#15803D] mt-0.5">
              {progress.identifiedCount}
            </p>
          </div>
          <div className="rounded-xl bg-[#FEF7E0] border border-[#FDE68A] p-3">
            <p className="text-xs text-[#8A5A00]">Yetishmayapti</p>
            <p className="font-display text-xl font-extrabold text-[#B97706] mt-0.5">
              {progress.missingCount}
            </p>
          </div>
        </div>

        <p className="text-xs text-[#5A4C78] leading-relaxed">
          Qolgan savollarni AI yordamida aniqlashni xohlaysizmi yoki qo‘lda o‘zingiz
          belgilaysizmi?
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void handleRunAiAuto(true)}
            className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer"
          >
            <Bot className="w-4 h-4" />
            <span>Qolgan {progress.missingCount} ta savolni AI aniqlasin</span>
          </button>

          <button
            type="button"
            onClick={handleManualFillRemaining}
            className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#F6F3FC] border border-[#D8CEEE] text-[#3B1870] text-sm font-semibold hover:bg-[#EDE8F8] transition-colors cursor-pointer"
          >
            <UserCheck className="w-4 h-4" />
            <span>Qolganlarini o‘zim belgilayman</span>
          </button>

          {progress.identifiedCount > 0 && (
            <button
              type="button"
              onClick={() => void handleSave(true)}
              disabled={saving}
              className="w-full py-2.5 rounded-xl text-xs font-semibold text-[#6B5D8A] hover:text-[#210B42] hover:bg-[#F6F3FC] transition-colors cursor-pointer"
            >
              Hozircha {progress.identifiedCount} ta tasdiqlangan savol bilan davom etish
            </button>
          )}
        </div>
      </div>
    </div>
  ) : null;

  // STEP 1: Mandatory Mode Selection Gate (questions are hidden until user selects a mode)
  if (step === 'select_mode') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#6333B5] mb-1">
              {document.subject || 'Umumiy fan'} · {document.fileName}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight">
              To‘g‘ri javoblarni aniqlash rejimini tanlang
            </h1>
            <p className="text-sm text-[#5A4C78] mt-1.5 max-w-2xl leading-relaxed">
              Savollar bilan ishlashni boshlashdan oldin quyidagi uchta rejimdan birini tanlang.
              Rejimni istalgan vaqtda o‘zgartirishingiz mumkin — avval tasdiqlangan javoblaringiz
              saqlanib qoladi.
            </p>
          </div>
        </div>

        {/* Live Progress Summary */}
        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#6B5D8A]">Joriy tayyorgarlik holati</p>
              <p className="font-display text-xl font-extrabold text-[#210B42] tabular-nums mt-0.5">
                {progress.identifiedCount} / {progress.totalQuestions} ta savolning javobi aniqlandi
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold tabular-nums">
              <span className="text-[#059669]">Aniqlangan: {progress.identifiedCount}</span>
              {progress.missingCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[#B97706]">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Belgilanmagan: {progress.missingCount}
                </span>
              )}
              <span className="text-[#3B1870]">{progress.progressPercent}%</span>
            </div>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#F1ECFA] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#3B1870] transition-all duration-300"
              style={{ width: `${progress.progressPercent}%` }}
            />
          </div>
          {document.hasOriginalAnswerKey && (
            <p className="text-xs text-[#5A4C78] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#059669] shrink-0" />
              Hujjat ichida tayyor javob kaliti aniqlandi. U hech qachon ruxsatingizsiz
              o‘zgartirilmaydi.
            </p>
          )}
        </div>

        {/* 3 Explicit Modes */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* 1. Manual Mode */}
          <button
            type="button"
            onClick={handleChooseManualMode}
            disabled={aiLoading}
            className={`text-left p-6 rounded-2xl border bg-white hover:border-[#6333B5] hover:bg-[#FAF8FE] transition-colors flex flex-col justify-between gap-5 cursor-pointer ${
              workflowMode === 'manual' ? 'border-[#6333B5] ring-2 ring-[#6333B5]/15' : 'border-[#E5DDF5]'
            }`}
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#EDE8F8] text-[#3B1870] flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#6333B5]">1-rejim · Manual</p>
                <h2 className="font-display text-lg font-bold text-[#210B42] mt-0.5">
                  Qo‘lda rejim
                </h2>
              </div>
              <p className="text-sm text-[#5A4C78] leading-relaxed">
                Har bir savol uchun to‘g‘ri javobni o‘zingiz ko‘rib chiqib, shaxsan belgilaysiz.
              </p>
            </div>
            <div className="pt-3 border-t border-[#F1ECFA] flex items-center justify-between text-xs font-semibold text-[#3B1870]">
              <span>Boshlash</span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </button>

          {/* 2. AI Auto Mode */}
          <button
            type="button"
            onClick={() => void handleRunAiAuto(true)}
            disabled={aiLoading}
            className={`text-left p-6 rounded-2xl border bg-white hover:border-[#BE185D] hover:bg-[#FFF9FC] transition-colors flex flex-col justify-between gap-5 cursor-pointer ${
              workflowMode === 'ai_auto' ? 'border-[#BE185D] ring-2 ring-[#BE185D]/15' : 'border-[#E5DDF5]'
            }`}
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#FDF2F8] text-[#BE185D] flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#BE185D]">2-rejim · AI Auto</p>
                <h2 className="font-display text-lg font-bold text-[#210B42] mt-0.5">
                  AI Avtomatik rejimi
                </h2>
              </div>
              <p className="text-sm text-[#5A4C78] leading-relaxed">
                AI savollar va hujjat materialini tahlil qilib, hali belgilanmagan javoblarni
                avtomatik aniqlaydi. Tasdiqlangan javoblarga tegmaydi.
              </p>
            </div>
            <div className="pt-3 border-t border-[#F1ECFA] flex items-center justify-between text-xs font-semibold text-[#BE185D]">
              <span>
                {progress.missingCount > 0
                  ? `${progress.missingCount} ta savolni aniqlash`
                  : 'Natijalarni ko‘rish'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </button>

          {/* 3. AI Assisted Mode */}
          <button
            type="button"
            onClick={() => void handleRunAiAssisted()}
            disabled={aiLoading}
            className={`text-left p-6 rounded-2xl border bg-white hover:border-[#B97706] hover:bg-[#FFFDF5] transition-colors flex flex-col justify-between gap-5 cursor-pointer ${
              workflowMode === 'ai_assisted' ? 'border-[#D97706] ring-2 ring-[#D97706]/15' : 'border-[#E5DDF5]'
            }`}
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#FEF7E0] text-[#B97706] flex items-center justify-center">
                <GitCompare className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#B97706]">3-rejim · AI Assisted</p>
                <h2 className="font-display text-lg font-bold text-[#210B42] mt-0.5">
                  AI Yordamchi rejimi
                </h2>
              </div>
              <p className="text-sm text-[#5A4C78] leading-relaxed">
                {document.hasOriginalAnswerKey
                  ? 'AI har bir savolga izohli taklif beradi va hujjatdagi asl kalit bilan tafovutlarni ko‘rsatadi. Siz qabul qilasiz, rad etasiz yoki o‘zgartirasiz.'
                  : 'AI har bir savol uchun javob va izoh taklif qiladi. Siz har bir taklifni qabul qilishingiz, rad etishingiz yoki o‘zgartirishingiz mumkin.'}
              </p>
            </div>
            <div className="pt-3 border-t border-[#F1ECFA] flex items-center justify-between text-xs font-semibold text-[#B97706]">
              <span>Takliflarni olish</span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs text-[#6B5D8A]">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#B97706] shrink-0" />
            Katta testlar (masalan, 200 ta savol) avtomatik ravishda 25 talik guruhlarda tahlil
            qilinadi.
          </span>
          {progress.identifiedCount > 0 && (
            <button
              type="button"
              onClick={handleClickProceed}
              className="inline-flex items-center gap-1.5 font-semibold text-[#3B1870] hover:underline cursor-pointer"
            >
              <span>Test yaratishga o‘tish ({progress.identifiedCount}/{progress.totalQuestions})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {missingAnswerModal}
      </div>
    );
  }

  // STEP 2: Review & Confirmation Screen (only shown after explicit mode selection)
  const activeMode = workflowMode || 'manual';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => setStep('select_mode')}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6333B5] hover:text-[#2E1259] mb-2 disabled:opacity-50 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Rejimni o‘zgartirish</span>
          </button>
          <p className="text-xs font-semibold text-[#6B5D8A]">
            {document.subject || 'Umumiy fan'} · {document.fileName} ·{' '}
            <span className="text-[#3B1870]">{MODE_LABELS[activeMode]}</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight mt-0.5">
            Javob kalitini tekshirish va tasdiqlash
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleSave(false)}
            disabled={saving || aiLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#D8CEEE] text-[#3B1870] text-sm font-semibold hover:bg-[#F4EFFC] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Saqlash</span>
          </button>

          <button
            type="button"
            onClick={handleClickProceed}
            disabled={saving || aiLoading || progress.totalQuestions === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <span>Test yaratishga o‘tish</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Progress Bar & Missing Notification */}
      <div className="bg-white border border-[#EAE3F7] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
          <span className="font-bold text-[#210B42] tabular-nums">
            {progress.identifiedCount} / {progress.totalQuestions} ta savolning javobi aniqlandi (
            {progress.progressPercent}%)
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold tabular-nums">
            {progress.missingCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[#B97706]">
                <AlertTriangle className="w-3.5 h-3.5" />
                {progress.missingCount} ta javob belgilanmagan
              </span>
            )}
            {progress.disagreementCount > 0 && (
              <span className="text-[#BE185D]">{progress.disagreementCount} ta tafovut</span>
            )}
            {progress.uncertainCount > 0 && (
              <span className="text-[#6B5D8A]">{progress.uncertainCount} ta shubhali</span>
            )}
          </div>
        </div>
        <div className="h-2.5 w-full rounded-full bg-[#F1ECFA] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#3B1870] transition-all duration-300"
            style={{ width: `${progress.progressPercent}%` }}
          />
        </div>
        {progress.missingCount > 0 && !aiLoading && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-[#F4EFFC] text-xs text-[#6B5D8A]">
            <span>
              <strong className="text-[#210B42]">
                {progress.identifiedCount} / {progress.totalQuestions}
              </strong>{' '}
              ta javob tayyor. Yana{' '}
              <strong className="text-[#B97706]">{progress.missingCount} ta</strong> savolga
              to‘g‘ri javob belgilanmagan.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilter('pending')}
                className="px-3 py-1.5 rounded-lg bg-[#FEF7E0] text-[#8A5A00] font-semibold hover:bg-[#FDE68A]/70 transition-colors cursor-pointer"
              >
                Belgilanmaganlarni ko‘rish
              </button>
              <button
                type="button"
                onClick={() => void handleRunAiAuto(true)}
                className="px-3 py-1.5 rounded-lg bg-[#EDE8F8] text-[#3B1870] font-semibold hover:bg-[#DFD6FB] transition-colors cursor-pointer"
              >
                Qolganlarini AI aniqlasin
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live AI Progress Banner */}
      {aiLoading && aiProgress && (
        <div
          role="status"
          className="flex items-center gap-3 p-4 rounded-xl bg-[#EDE8F8] border border-[#D8CEEE] text-sm text-[#2E1259]"
        >
          <Loader2 className="w-5 h-5 animate-spin text-[#4A1F91] shrink-0" />
          <span className="font-medium tabular-nums">
            AI tahlili davom etmoqda: {aiProgress.completed} / {aiProgress.total} savol
            qayta ishlandi...
          </span>
        </div>
      )}

      {/* Feedback Banners */}
      {error && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-sm text-[#9D174D]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {authNeeded && onRequestSignIn && (
              <button
                type="button"
                onClick={onRequestSignIn}
                className="px-3.5 py-2 rounded-lg bg-[#3B1870] text-white text-xs font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer whitespace-nowrap"
              >
                Google bilan kirish
              </button>
            )}
            {resumeMode && (
              <button
                type="button"
                onClick={() =>
                  void (resumeMode === 'ai_auto' ? handleRunAiAuto(true) : handleRunAiAssisted())
                }
                disabled={aiLoading}
                className="px-3.5 py-2 rounded-lg bg-white border border-[#F9A8D4] text-[#9D174D] text-xs font-semibold hover:bg-[#FFF5FA] transition-colors cursor-pointer whitespace-nowrap"
              >
                Qolgan {progress.missingCount} ta savolni davom ettirish
              </button>
            )}
          </div>
        </div>
      )}

      {statusMessage && !aiLoading && (
        <div
          role="status"
          className="flex items-start gap-2.5 p-4 rounded-xl bg-[#EDE8F8] text-sm text-[#2E1259]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#4A1F91]" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Toolbar: Filters + Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#EAE3F7] rounded-xl w-fit max-w-full">
          {(
            [
              { id: 'all', label: `Barchasi (${progress.totalQuestions})` },
              { id: 'pending', label: `Belgilanmagan (${progress.missingCount})` },
              { id: 'disagreement', label: 'Tafovut / Shubhali' },
              { id: 'verified', label: `Tasdiqlangan (${progress.identifiedCount})` },
              { id: 'ai_generated', label: 'AI savollari' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#3B1870] text-white'
                  : 'text-[#5A4C78] hover:bg-[#F6F3FC]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {document.hasOriginalAnswerKey &&
            items.some((q) => !q.finalAnswerId && Boolean(q.originalAnswerId)) && (
              <button
                type="button"
                onClick={handleAcceptAllOriginals}
                className="px-3 py-2 rounded-xl bg-white border border-[#D8CEEE] text-[#3B1870] text-xs font-semibold hover:bg-[#F4EFFC] transition-colors cursor-pointer"
              >
                Asl kalitni qabul qilish
              </button>
            )}
          {items.some((q) => q.aiConfidence === 'high' && !q.finalAnswerId && q.aiSuggestedAnswerId) && (
            <button
              type="button"
              onClick={handleAcceptConfidentAi}
              className="px-3 py-2 rounded-xl bg-[#EDE8F8] text-[#3B1870] text-xs font-semibold hover:bg-[#DFD6FB] transition-colors cursor-pointer"
            >
              Ishonchli AI takliflarini qabul qilish
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowGenerator((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FEF7E0] text-[#8A5A00] text-xs font-semibold hover:bg-[#FDE68A]/70 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>AI bilan savol qo‘shish</span>
          </button>
        </div>
      </div>

      {/* Optional AI Question Generator Panel */}
      {showGenerator && (
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-[#210B42]">
              Qo‘shimcha mashq savollarini yaratish (AI)
            </h3>
            <p className="text-xs text-[#6B5D8A] mt-1">
              Yaratilgan savollar hujjatdagi asl savollardan alohida &ldquo;AI yaratgan savol&rdquo;
              deb belgilanadi va tasdiqlash uchun ko‘rsatiladi.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label htmlFor="gen-count" className="block text-xs font-semibold text-[#210B42] mb-1">
                Savollar soni
              </label>
              <input
                id="gen-count"
                type="number"
                min={1}
                max={15}
                value={genCount}
                onChange={(e) =>
                  setGenCount(Math.max(1, Math.min(15, Number(e.target.value) || 1)))
                }
                className="w-full px-3.5 py-2 rounded-xl border border-[#D8CEEE] text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="gen-diff" className="block text-xs font-semibold text-[#210B42] mb-1">
                Qiyinlik darajasi
              </label>
              <select
                id="gen-diff"
                value={genDifficulty}
                onChange={(e) => setGenDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                className="w-full px-3.5 py-2 rounded-xl border border-[#D8CEEE] text-sm bg-white"
              >
                <option value="easy">Oson</option>
                <option value="medium">O‘rtacha</option>
                <option value="hard">Qiyin</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => void handleGenerateExtra()}
              disabled={genLoading}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {genLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />}
              <span>{genLoading ? 'Yaratilmoqda...' : 'Savollar yaratish'}</span>
            </button>
          </div>

          {draftAiQuestions.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-[#F1ECFA]">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#210B42]">
                  Tekshirish uchun yangi AI savollari ({draftAiQuestions.length})
                </p>
                <button
                  type="button"
                  onClick={() => void handleApproveDraftAi()}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-[#047857] cursor-pointer"
                >
                  Kutubxonaga qo‘shish
                </button>
              </div>
              {draftAiQuestions.map((dq, idx) => (
                <div
                  key={dq.id}
                  className="p-4 rounded-xl bg-[#FAF9FE] border border-[#EAE3F7] space-y-2"
                >
                  <p className="text-xs font-semibold text-[#6333B5]">
                    AI yaratgan savol #{idx + 1} · Tavsiya: {dq.aiSuggestedAnswerId || 'noaniq'}
                  </p>
                  <p className="text-sm font-medium text-[#210B42]">{dq.text}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {dq.options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setDraftAiQuestions((prev) =>
                            prev.map((item) =>
                              item.id === dq.id ? { ...item, finalAnswerId: opt.id } : item
                            )
                          )
                        }
                        className={`text-left px-3 py-2 rounded-lg text-xs border cursor-pointer ${
                          dq.finalAnswerId === opt.id
                            ? 'bg-[#3B1870] border-[#3B1870] text-white font-semibold'
                            : dq.aiSuggestedAnswerId === opt.id
                            ? 'bg-[#EDE8F8] border-[#C4B5FD] text-[#2E1259]'
                            : 'bg-white border-[#EAE3F7] text-[#4B3D6B]'
                        }`}
                      >
                        {opt.id}) {opt.text}
                      </button>
                    ))}
                  </div>
                  {dq.aiExplanation && <p className="text-xs text-[#6B5D8A]">{dq.aiExplanation}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Question Cards */}
      <div className="space-y-4">
        {filteredItems.map((q) => {
          const isMissing = !q.finalAnswerId || q.finalAnswerId.trim().length === 0;
          const hasDisagreement =
            Boolean(q.originalAnswerId) &&
            Boolean(q.aiSuggestedAnswerId) &&
            q.originalAnswerId.toUpperCase() !== q.aiSuggestedAnswerId.toUpperCase();
          const showSuggestionControls =
            Boolean(q.aiSuggestedAnswerId) &&
            (isMissing ||
              q.finalAnswerId.toUpperCase() !== q.aiSuggestedAnswerId.toUpperCase());

          return (
            <div
              key={q.id}
              data-question-id={q.id}
              data-missing={isMissing ? 'true' : 'false'}
              className={`bg-white rounded-2xl p-5 sm:p-6 border space-y-4 ${
                hasDisagreement && isMissing
                  ? 'border-[#E6A817]'
                  : q.aiConfidence === 'uncertain' && isMissing
                  ? 'border-[#F9A8D4]'
                  : isMissing
                  ? 'border-[#F5C344]/80 bg-[#FFFEF9]'
                  : 'border-[#EAE3F7]'
              }`}
            >
              {/* Meta Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#736593]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-bold text-[#2E1259] tabular-nums">Savol #{q.number}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={q.source === 'ai_generated' ? 'text-[#B97706] font-semibold' : ''}
                  >
                    {q.source === 'ai_generated' ? 'AI yaratgan savol' : 'Hujjatdan olingan'}
                  </span>
                  {q.source === 'ai_generated' && q.difficulty !== 'unspecified' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {q.difficulty === 'easy'
                          ? 'Oson'
                          : q.difficulty === 'medium'
                          ? 'O‘rtacha'
                          : 'Qiyin'}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5 font-semibold">
                  {!isMissing ? (
                    <span className="inline-flex items-center gap-1 text-[#059669]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Tasdiqlangan: {q.finalAnswerId}
                    </span>
                  ) : hasDisagreement ? (
                    <span className="inline-flex items-center gap-1 text-[#B97706]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Tafovut aniqlandi
                    </span>
                  ) : q.aiConfidence === 'uncertain' ? (
                    <span className="inline-flex items-center gap-1 text-[#BE185D]">
                      <HelpCircle className="w-3.5 h-3.5" />
                      Shubhali (tekshiring)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#B97706]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Javob belgilanmagan
                    </span>
                  )}
                </div>
              </div>

              <p className="text-sm sm:text-base font-medium text-[#210B42] leading-relaxed">
                {q.text}
              </p>

              {/* Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {q.options.map((opt) => {
                  const isFinal = q.finalAnswerId.toUpperCase() === opt.id.toUpperCase();
                  const isOrig = q.originalAnswerId.toUpperCase() === opt.id.toUpperCase();
                  const isAi = q.aiSuggestedAnswerId.toUpperCase() === opt.id.toUpperCase();

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSetFinalAnswer(q.id, opt.id)}
                      className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                        isFinal
                          ? 'bg-[#3B1870] border-[#3B1870] text-white'
                          : isAi && hasDisagreement
                          ? 'bg-[#FEF7E0] border-[#F5C344] text-[#210B42]'
                          : isOrig || isAi
                          ? 'bg-[#EDE8F8] border-[#C4B5FD] text-[#210B42]'
                          : 'bg-[#FAF9FE] border-[#EAE3F7] text-[#392B59] hover:border-[#A78BFA]'
                      }`}
                    >
                      <span className="text-sm leading-snug">
                        <strong className="font-bold mr-1.5">{opt.id})</strong>
                        {opt.text}
                      </span>
                      {isFinal && <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#F5C344]" />}
                    </button>
                  );
                })}
              </div>

              {/* Comparison / AI Suggestion Controls */}
              {(q.originalAnswerId || q.aiSuggestedAnswerId || q.aiExplanation || q.explanation) && (
                <div className="pt-3 border-t border-[#F1ECFA] space-y-2.5 text-xs text-[#5A4C78]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {q.originalAnswerId && (
                        <span>
                          <strong className="text-[#210B42]">Hujjatdagi asl javob:</strong>{' '}
                          {q.originalAnswerId}
                        </span>
                      )}
                      {q.aiSuggestedAnswerId && (
                        <span>
                          <strong className="text-[#4A1F91]">AI taklifi:</strong>{' '}
                          {q.aiSuggestedAnswerId} (
                          {q.aiConfidence === 'high'
                            ? 'ishonchli'
                            : q.aiConfidence === 'medium'
                            ? 'o‘rtacha ishonch'
                            : 'shubhali / noaniq'}
                          )
                        </span>
                      )}
                    </div>

                    {/* Explicit Accept / Reject actions for AI Assisted suggestions */}
                    {showSuggestionControls && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAcceptSuggestion(q.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#059669] text-white font-semibold hover:bg-[#047857] transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Qabul qilish ({q.aiSuggestedAnswerId})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectSuggestion(q.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#E5DDF5] text-[#6B5D8A] font-semibold hover:bg-[#FDF2F8] hover:text-[#9D174D] hover:border-[#FBCFE8] transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Rad etish</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {(q.aiExplanation || q.explanation) && (
                    <p className="leading-relaxed text-[#4B3D6B] bg-[#FAF9FE] rounded-xl px-3.5 py-2.5">
                      {q.aiExplanation || q.explanation}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {filteredItems.length === 0 && (
          <div className="bg-white border border-[#EAE3F7] rounded-2xl p-10 text-center text-sm text-[#6B5D8A]">
            Ushbu filtr bo‘yicha savollar topilmadi.
          </div>
        )}
      </div>

      {missingAnswerModal}
    </div>
  );
}
