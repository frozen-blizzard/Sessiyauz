import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  GitCompare,
  HelpCircle,
  Loader2,
  Plus,
  Save,
  UserCheck,
} from 'lucide-react';
import { requestAdditionalAiQuestions, requestAiSuggestions } from '../lib/aiApi';
import type {
  QuestionDifficulty,
  QuestionItem,
  StudyDocument,
  VerificationMode,
} from '../types/models';
import {
  classifyVerificationStatus,
  countVerifiedQuestions,
  generateId,
} from '../utils/quizLogic';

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
}

export function VerifyAnswersPage({
  document,
  questions,
  onSaveQuestions,
  onAppendQuestions,
  onProceedToConfigure,
  onIncrementAiUsage,
}: VerifyAnswersPageProps) {
  const [items, setItems] = useState<QuestionItem[]>(questions);
  const [selectedMode, setSelectedMode] = useState<VerificationMode>(
    document.verificationMode !== 'unset' ? document.verificationMode : 'unset'
  );
  const [filter, setFilter] = useState<'all' | 'pending' | 'disagreement' | 'verified' | 'ai_generated'>('all');
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // AI Question Generator drawer state
  const [showGenerator, setShowGenerator] = useState(false);
  const [genCount, setGenCount] = useState(3);
  const [genDifficulty, setGenDifficulty] = useState<Exclude<QuestionDifficulty, 'unspecified'>>('medium');
  const [genLoading, setGenLoading] = useState(false);
  const [draftAiQuestions, setDraftAiQuestions] = useState<QuestionItem[]>([]);

  const verifiedCount = useMemo(() => countVerifiedQuestions(items), [items]);
  const disagreementCount = useMemo(
    () => items.filter((q) => q.verificationStatus === 'disagreement' && !q.finalAnswerId).length,
    [items]
  );

  const filteredItems = useMemo(() => {
    return items.filter((q) => {
      if (filter === 'all') return true;
      if (filter === 'pending') return !q.finalAnswerId;
      if (filter === 'disagreement') {
        const hasDiff =
          q.originalAnswerId &&
          q.aiSuggestedAnswerId &&
          q.originalAnswerId.toUpperCase() !== q.aiSuggestedAnswerId.toUpperCase();
        return hasDiff || q.aiConfidence === 'uncertain';
      }
      if (filter === 'verified') return Boolean(q.finalAnswerId);
      if (filter === 'ai_generated') return q.source === 'ai_generated';
      return true;
    });
  }, [items, filter]);

  const handleSelectManualMode = async () => {
    setSelectedMode('manual');
    setError(null);
    setStatusMessage('Qo‘lda belgilash rejimi faollashtirildi. Har bir savoldan to‘g‘ri javobni tanlang.');
  };

  const handleRunAiMode = async (mode: 'ai_suggest' | 'ai_compare') => {
    setError(null);
    setStatusMessage(null);
    setAiLoading(true);
    setSelectedMode(mode);

    try {
      const targetQuestions = items.slice(0, 50);
      const suggestions = await requestAiSuggestions(
        targetQuestions,
        mode === 'ai_compare' ? 'compare' : 'suggest'
      );
      await onIncrementAiUsage();

      const suggestionMap = new Map(suggestions.map((s) => [s.id, s]));
      const next = items.map((q) => {
        const sug = suggestionMap.get(q.id);
        if (!sug) return q;
        // Never silently overwrite originalAnswerId OR force finalAnswerId without user confirmation!
        const nextStatus = classifyVerificationStatus(
          q.originalAnswerId,
          sug.aiSuggestedAnswerId,
          q.finalAnswerId,
          sug.aiConfidence
        );
        return {
          ...q,
          aiSuggestedAnswerId: sug.aiSuggestedAnswerId,
          aiConfidence: sug.aiConfidence,
          aiExplanation: sug.aiExplanation,
          verificationStatus: nextStatus,
        };
      });

      setItems(next);
      await onSaveQuestions(next, mode);

      const diffs = next.filter(
        (q) =>
          q.originalAnswerId &&
          q.aiSuggestedAnswerId &&
          q.originalAnswerId.toUpperCase() !== q.aiSuggestedAnswerId.toUpperCase()
      ).length;

      const uncertain = next.filter((q) => q.aiConfidence === 'uncertain').length;

      setStatusMessage(
        mode === 'ai_compare'
          ? `AI tahlili yakunlandi: ${diffs} ta tafovut va ${uncertain} ta shubhali savol aniqlandi. Yakuniy javobni o‘zingiz tasdiqlang.`
          : `AI takliflari tayyor (${uncertain} ta shubhali savol alohida belgilandi). Tekshirib, kerak bo‘lsa tuzating.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI tahlilida xatolik yuz berdi.');
    } finally {
      setAiLoading(false);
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
    setStatusMessage('Faqat AI ishonchli deb belgilagan javoblar qabul qilindi. Shubhali savollarni qo‘lda tekshiring.');
  };

  const handleAcceptAllOriginals = () => {
    setItems((prev) =>
      prev.map((q) => {
        if (q.originalAnswerId) {
          return {
            ...q,
            finalAnswerId: q.originalAnswerId,
            verificationStatus: 'verified',
            updatedAt: new Date().toISOString(),
          };
        }
        return q;
      })
    );
    setStatusMessage('Hujjatdagi mavjud asl javob kaliti barcha mos savollar uchun tanlandi.');
  };

  const handleSave = async (proceedAfter: boolean) => {
    setError(null);
    setSaving(true);
    try {
      await onSaveQuestions(items, selectedMode === 'unset' ? 'manual' : selectedMode);
      setStatusMessage('Barcha tasdiqlangan javoblar saqlandi.');
      if (proceedAfter) {
        onProceedToConfigure();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateExtra = async () => {
    setError(null);
    setGenLoading(true);
    try {
      const sourceText =
        document.rawTextExcerpt && document.rawTextExcerpt.trim().length >= 30
          ? document.rawTextExcerpt
          : items.map((q) => `${q.number}. ${q.text} ${q.options.map((o) => `${o.id}) ${o.text}`).join(' ')}`).join('\n');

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

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#6333B5] mb-1">
            {document.subject || 'Umumiy fan'} · {document.fileName}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight">
            To‘g‘ri javoblarni kim belgilaydi?
          </h1>
          <p className="text-sm text-[#5A4C78] mt-1 tabular-nums">
            {verifiedCount} / {items.length} ta savol tasdiqlangan
            {disagreementCount > 0 ? ` · ${disagreementCount} ta tafovut/shubhali savol` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#D8CEEE] text-[#3B1870] text-sm font-semibold hover:bg-[#F4EFFC] transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Saqlash</span>
          </button>

          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={saving || verifiedCount === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <span>Test yaratishga o‘tish</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3 Core Choices */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={handleSelectManualMode}
          disabled={aiLoading}
          className={`text-left p-5 rounded-2xl border transition-colors cursor-pointer ${
            selectedMode === 'manual'
              ? 'bg-[#EDE8F8] border-[#6333B5]'
              : 'bg-white border-[#EAE3F7] hover:border-[#C4B5FD]'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-[#F6F3FC] text-[#4A1F91] flex items-center justify-center mb-3">
            <UserCheck className="w-5 h-5" />
          </div>
          <p className="text-xs font-semibold text-[#6333B5]">Variant A</p>
          <h2 className="font-display text-base font-bold text-[#210B42] mt-0.5">
            O‘zim belgilayman
          </h2>
          <p className="text-xs text-[#5A4C78] mt-1.5 leading-relaxed">
            Har bir savol uchun to‘g‘ri javobni qo‘lda tanlab saqlang.
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleRunAiMode('ai_suggest')}
          disabled={aiLoading}
          className={`text-left p-5 rounded-2xl border transition-colors cursor-pointer ${
            selectedMode === 'ai_suggest'
              ? 'bg-[#EDE8F8] border-[#6333B5]'
              : 'bg-white border-[#EAE3F7] hover:border-[#C4B5FD]'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-[#FDF2F8] text-[#BE185D] flex items-center justify-center mb-3">
            {aiLoading && selectedMode === 'ai_suggest' ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Bot className="w-5 h-5" />
            )}
          </div>
          <p className="text-xs font-semibold text-[#BE185D]">Variant B</p>
          <h2 className="font-display text-base font-bold text-[#210B42] mt-0.5">
            AI belgilab bersin
          </h2>
          <p className="text-xs text-[#5A4C78] mt-1.5 leading-relaxed">
            AI izoh bilan javob taklif qiladi, shubhalilarini alohida belgilaydi.
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleRunAiMode('ai_compare')}
          disabled={aiLoading || !document.hasOriginalAnswerKey}
          className={`text-left p-5 rounded-2xl border transition-colors ${
            !document.hasOriginalAnswerKey
              ? 'bg-[#F8F6FC] border-[#EAE3F7] opacity-60 cursor-not-allowed'
              : selectedMode === 'ai_compare'
              ? 'bg-[#EDE8F8] border-[#6333B5] cursor-pointer'
              : 'bg-white border-[#EAE3F7] hover:border-[#C4B5FD] cursor-pointer'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-[#FEF7E0] text-[#B97706] flex items-center justify-center mb-3">
            {aiLoading && selectedMode === 'ai_compare' ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <GitCompare className="w-5 h-5" />
            )}
          </div>
          <p className="text-xs font-semibold text-[#B97706]">Variant C</p>
          <h2 className="font-display text-base font-bold text-[#210B42] mt-0.5">
            Mavjud javoblarni AI bilan tekshirish
          </h2>
          <p className="text-xs text-[#5A4C78] mt-1.5 leading-relaxed">
            {document.hasOriginalAnswerKey
              ? 'Asl kalitni saqlagan holda AI tahlili bilan tafovutlarni solishtiring.'
              : 'Bu hujjatda tayyor javob kaliti topilmadi.'}
          </p>
        </button>
      </div>

      {/* Feedback Banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-4 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-sm text-[#9D174D]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {statusMessage && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-[#EDE8F8] text-sm text-[#2E1259]">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#4A1F91]" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Toolbar: Filters + Quick Actions + AI Question Generator Trigger */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#EAE3F7] rounded-xl">
          {(
            [
              { id: 'all', label: `Barchasi (${items.length})` },
              { id: 'pending', label: `Belgilanmagan (${items.length - verifiedCount})` },
              { id: 'disagreement', label: 'Tafovut / Shubhali' },
              { id: 'verified', label: `Tasdiqlangan (${verifiedCount})` },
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
          {document.hasOriginalAnswerKey && (
            <button
              type="button"
              onClick={handleAcceptAllOriginals}
              className="px-3 py-2 rounded-xl bg-white border border-[#D8CEEE] text-[#3B1870] text-xs font-semibold hover:bg-[#F4EFFC] transition-colors cursor-pointer"
            >
              Asl kalitni qabul qilish
            </button>
          )}
          {items.some((q) => q.aiConfidence === 'high' && !q.finalAnswerId) && (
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
              Yaratilgan savollar hujjatdagi asl savollardan alohida &ldquo;AI yaratgan savol&rdquo; deb belgilanadi va tasdiqlash uchun ko‘rsatiladi.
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
                onChange={(e) => setGenCount(Math.max(1, Math.min(15, Number(e.target.value) || 1)))}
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
              onClick={handleGenerateExtra}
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
                  onClick={handleApproveDraftAi}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-[#047857] cursor-pointer"
                >
                  Kutubxonaga qo‘shish
                </button>
              </div>
              {draftAiQuestions.map((dq, idx) => (
                <div key={dq.id} className="p-4 rounded-xl bg-[#FAF9FE] border border-[#EAE3F7] space-y-2">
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
                  {dq.aiExplanation && (
                    <p className="text-xs text-[#6B5D8A]">{dq.aiExplanation}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Question Review Cards */}
      <div className="space-y-4">
        {filteredItems.map((q) => {
          const hasDisagreement =
            Boolean(q.originalAnswerId) &&
            Boolean(q.aiSuggestedAnswerId) &&
            q.originalAnswerId.toUpperCase() !== q.aiSuggestedAnswerId.toUpperCase();

          return (
            <div
              key={q.id}
              className={`bg-white rounded-2xl p-5 sm:p-6 border space-y-4 ${
                hasDisagreement && !q.finalAnswerId
                  ? 'border-[#E6A817]'
                  : q.aiConfidence === 'uncertain' && !q.finalAnswerId
                  ? 'border-[#F9A8D4]'
                  : 'border-[#EAE3F7]'
              }`}
            >
              {/* Meta header line (zero-pill unboxed typography) */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#736593]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-bold text-[#2E1259] tabular-nums">Savol #{q.number}</span>
                  <span aria-hidden="true">·</span>
                  <span className={q.source === 'ai_generated' ? 'text-[#B97706] font-semibold' : ''}>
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
                  {q.finalAnswerId ? (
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
                    <span className="text-[#8373A5]">Javob tanlanmagan</span>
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

              {/* Comparison / Explanation block */}
              {(q.originalAnswerId || q.aiSuggestedAnswerId || q.aiExplanation || q.explanation) && (
                <div className="pt-3 border-t border-[#F1ECFA] space-y-2 text-xs text-[#5A4C78]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {q.originalAnswerId && (
                      <span>
                        <strong className="text-[#210B42]">Hujjatdagi asl javob:</strong> {q.originalAnswerId}
                      </span>
                    )}
                    {q.aiSuggestedAnswerId && (
                      <span>
                        <strong className="text-[#4A1F91]">AI taklifi:</strong> {q.aiSuggestedAnswerId}
                        {' '}
                        ({q.aiConfidence === 'high' ? 'ishonchli' : q.aiConfidence === 'medium' ? 'o‘rtacha ishonch' : 'shubhali / noaniq'})
                      </span>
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
    </div>
  );
}
