import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  Send,
  XCircle,
} from 'lucide-react';
import type { QuestionItem, TestAttempt } from '../types/models';
import {
  formatDurationUz,
  getDisplayOptionsForQuestion,
} from '../utils/quizLogic';

interface InteractiveTestPageProps {
  attempt: TestAttempt;
  questions: QuestionItem[];
  onSaveProgress: (patch: {
    answers: Record<string, string>;
    currentIndex: number;
    remainingSeconds: number;
    timeSpentSeconds: number;
  }) => Promise<void>;
  onFinishAttempt: (finalState: {
    answers: Record<string, string>;
    timeSpentSeconds: number;
    remainingSeconds: number;
  }) => Promise<void>;
  onExit: () => void;
}

export function InteractiveTestPage({
  attempt,
  questions,
  onSaveProgress,
  onFinishAttempt,
  onExit,
}: InteractiveTestPageProps) {
  const questionMap = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const orderedQuestions = useMemo(
    () =>
      attempt.questionIds
        .map((id) => questionMap.get(id))
        .filter((q): q is QuestionItem => Boolean(q)),
    [attempt.questionIds, questionMap]
  );

  const [answers, setAnswers] = useState<Record<string, string>>(attempt.answers || {});
  const [currentIndex, setCurrentIndex] = useState(
    Math.min(attempt.currentIndex || 0, Math.max(0, orderedQuestions.length - 1))
  );
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [remainingSeconds, setRemainingSeconds] = useState(attempt.remainingSeconds);
  const [timeSpentSeconds, setTimeSpentSeconds] = useState(attempt.timeSpentSeconds);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const answersRef = useRef(answers);
  const currentIndexRef = useRef(currentIndex);
  const remainingRef = useRef(remainingSeconds);
  const spentRef = useRef(timeSpentSeconds);
  const finishedRef = useRef(false);

  answersRef.current = answers;
  currentIndexRef.current = currentIndex;
  remainingRef.current = remainingSeconds;
  spentRef.current = timeSpentSeconds;

  const hasTimer = attempt.timeLimitSeconds > 0;
  const isPractice = attempt.mode === 'practice';

  const handleFinish = async () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setSubmitting(true);
    try {
      await onFinishAttempt({
        answers: answersRef.current,
        timeSpentSeconds: spentRef.current,
        remainingSeconds: remainingRef.current,
      });
    } catch {
      finishedRef.current = false;
      setSubmitting(false);
    }
  };

  // Timer tick (counts spent time + countdown when limit > 0)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (finishedRef.current) return;
      setTimeSpentSeconds((s) => s + 1);
      if (hasTimer) {
        setRemainingSeconds((r) => {
          if (r <= 1) {
            void handleFinish();
            return 0;
          }
          return r - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasTimer]);

  // Periodic background progress save every 15s
  useEffect(() => {
    const saveId = window.setInterval(() => {
      if (finishedRef.current) return;
      void onSaveProgress({
        answers: answersRef.current,
        currentIndex: currentIndexRef.current,
        remainingSeconds: remainingRef.current,
        timeSpentSeconds: spentRef.current,
      });
    }, 15000);
    return () => window.clearInterval(saveId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentQuestion = orderedQuestions[currentIndex];
  const answeredCount = orderedQuestions.filter((q) => Boolean(answers[q.id])).length;
  const progressPercent =
    orderedQuestions.length > 0 ? Math.round((answeredCount / orderedQuestions.length) * 100) : 0;

  if (!currentQuestion) {
    return (
      <div className="bg-white border border-[#EAE3F7] rounded-2xl p-8 text-center space-y-4">
        <p className="text-sm text-[#5A4C78]">Test savollari topilmadi.</p>
        <button
          type="button"
          onClick={onExit}
          className="px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold cursor-pointer"
        >
          Kutubxonaga qaytish
        </button>
      </div>
    );
  }

  const displayOptions = getDisplayOptionsForQuestion(
    currentQuestion,
    attempt.randomizeOptions,
    attempt.optionOrderSeed
  );

  const selectedOptionId = answers[currentQuestion.id] || '';
  const isCorrectSelected =
    selectedOptionId.toUpperCase() === currentQuestion.finalAnswerId.toUpperCase();

  const handleSelectOption = (optionId: string) => {
    // In Practice mode, lock answer after first selection to give honest immediate feedback
    if (isPractice && selectedOptionId) return;
    const nextAnswers = { ...answers, [currentQuestion.id]: optionId };
    setAnswers(nextAnswers);
    void onSaveProgress({
      answers: nextAnswers,
      currentIndex,
      remainingSeconds,
      timeSpentSeconds,
    });
  };

  const handleGoIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(orderedQuestions.length - 1, idx));
    setCurrentIndex(clamped);
    void onSaveProgress({
      answers,
      currentIndex: clamped,
      remainingSeconds,
      timeSpentSeconds,
    });
  };

  const lowTimeWarning = hasTimer && remainingSeconds <= 60;

  return (
    <div className="space-y-6">
      {/* Sticky top session strip */}
      <div className="bg-white border border-[#EAE3F7] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#6333B5]">
            {isPractice ? 'Mashq rejimi' : 'Imtihon rejimi'} · {attempt.subject}
          </p>
          <h1 className="font-display text-base sm:text-lg font-bold text-[#210B42] truncate">
            {attempt.testTitle}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {hasTimer ? (
            <div
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-mono text-sm font-bold tabular-nums ${
                lowTimeWarning
                  ? 'bg-[#FDF2F8] text-[#BE185D]'
                  : 'bg-[#EDE8F8] text-[#2E1259]'
              }`}
              aria-label="Qolgan vaqt"
            >
              <Clock className="w-4 h-4" />
              <span>{formatDurationUz(remainingSeconds)}</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F6F3FC] text-[#4A1F91] font-mono text-sm font-semibold tabular-nums">
              <Clock className="w-4 h-4" />
              <span>{formatDurationUz(timeSpentSeconds)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowSubmitModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B1870] text-white text-xs sm:text-sm font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Yakunlash</span>
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-[#6B5D8A] tabular-nums">
          <span>
            Savol {currentIndex + 1} / {orderedQuestions.length}
          </span>
          <span>
            Javob berilgan: {answeredCount} / {orderedQuestions.length} ({progressPercent}%)
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-[#EDE8F8] overflow-hidden">
          <div
            className="h-full bg-[#4A1F91] rounded-full transition-all duration-200"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Main Split: Question Card + Navigator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#EAE3F7] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-[#736593] tabular-nums">
              <span className="font-bold text-[#2E1259]">Savol #{currentIndex + 1}</span>
              {' · '}
              <span>
                {currentQuestion.source === 'ai_generated' ? 'AI yaratgan savol' : 'Hujjatdan olingan'}
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                setFlagged((prev) => ({
                  ...prev,
                  [currentQuestion.id]: !prev[currentQuestion.id],
                }))
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                flagged[currentQuestion.id]
                  ? 'bg-[#FEF7E0] text-[#B97706]'
                  : 'text-[#736593] hover:bg-[#F6F3FC]'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>{flagged[currentQuestion.id] ? 'Belgilangan' : 'Belgilab qo‘yish'}</span>
            </button>
          </div>

          <h2 className="font-display text-lg sm:text-xl font-bold text-[#210B42] leading-snug">
            {currentQuestion.text}
          </h2>

          <div className="space-y-3">
            {displayOptions.map((opt, idx) => {
              const displayLetter = String.fromCharCode(65 + idx);
              const isSelected = selectedOptionId.toUpperCase() === opt.id.toUpperCase();
              const isCorrectOption =
                currentQuestion.finalAnswerId.toUpperCase() === opt.id.toUpperCase();

              let buttonStyle =
                'bg-[#FAF9FE] border-[#EAE3F7] text-[#210B42] hover:border-[#7E51D1] hover:bg-[#F4EFFC]';

              if (isPractice && selectedOptionId) {
                if (isCorrectOption) {
                  buttonStyle = 'bg-[#ECFDF5] border-[#10B981] text-[#065F46]';
                } else if (isSelected && !isCorrectOption) {
                  buttonStyle = 'bg-[#FDF2F8] border-[#EC4899] text-[#9D174D]';
                } else {
                  buttonStyle = 'bg-[#FAF9FE] border-[#EAE3F7] text-[#736593] opacity-75';
                }
              } else if (isSelected) {
                buttonStyle = 'bg-[#3B1870] border-[#3B1870] text-white';
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectOption(opt.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start justify-between gap-3 cursor-pointer ${buttonStyle}`}
                >
                  <span className="text-sm sm:text-base leading-snug">
                    <strong className="font-bold mr-2.5">{displayLetter})</strong>
                    {opt.text}
                  </span>

                  {isPractice && selectedOptionId && isCorrectOption && (
                    <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
                  )}
                  {isPractice && selectedOptionId && isSelected && !isCorrectOption && (
                    <XCircle className="w-5 h-5 text-[#BE185D] shrink-0 mt-0.5" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Immediate feedback in Practice mode */}
          {isPractice && selectedOptionId && (
            <div
              className={`rounded-xl p-4 space-y-1.5 text-sm ${
                isCorrectSelected
                  ? 'bg-[#ECFDF5] text-[#065F46]'
                  : 'bg-[#FDF2F8] text-[#9D174D]'
              }`}
            >
              <p className="font-bold flex items-center gap-2">
                {isCorrectSelected ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    To‘g‘ri javob!
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4" />
                    Noto‘g‘ri. To‘g‘ri variant:{' '}
                    {displayOptions.findIndex(
                      (o) => o.id.toUpperCase() === currentQuestion.finalAnswerId.toUpperCase()
                    ) >= 0
                      ? String.fromCharCode(
                          65 +
                            displayOptions.findIndex(
                              (o) =>
                                o.id.toUpperCase() ===
                                currentQuestion.finalAnswerId.toUpperCase()
                            )
                        )
                      : currentQuestion.finalAnswerId}
                  </>
                )}
              </p>
              {(currentQuestion.explanation || currentQuestion.aiExplanation) && (
                <p className="text-xs leading-relaxed opacity-90 pt-1">
                  {currentQuestion.explanation || currentQuestion.aiExplanation}
                </p>
              )}
            </div>
          )}

          {/* Previous / Next Navigation */}
          <div className="pt-4 border-t border-[#F1ECFA] flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => handleGoIndex(currentIndex - 1)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#D8CEEE] text-[#3B1870] text-sm font-semibold hover:bg-[#F4EFFC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Oldingi</span>
            </button>

            {currentIndex < orderedQuestions.length - 1 ? (
              <button
                type="button"
                onClick={() => handleGoIndex(currentIndex + 1)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer"
              >
                <span>Keyingi</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#059669] text-white text-sm font-semibold hover:bg-[#047857] transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Testni topshirish</span>
              </button>
            )}
          </div>
        </div>

        {/* Question Navigator Grid */}
        <aside className="lg:col-span-4 bg-white border border-[#EAE3F7] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#210B42]">
              Savollar xaritasi
            </h3>
            <span className="text-xs text-[#736593] tabular-nums">
              {answeredCount}/{orderedQuestions.length}
            </span>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-5 gap-2">
            {orderedQuestions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isAnswered = Boolean(answers[q.id]);
              const isFlag = Boolean(flagged[q.id]);
              const isRight =
                isPractice &&
                isAnswered &&
                answers[q.id].toUpperCase() === q.finalAnswerId.toUpperCase();

              let cellClass = 'bg-[#FAF9FE] text-[#5A4C78] border-[#EAE3F7]';
              if (isCurrent) {
                cellClass = 'bg-[#3B1870] text-white border-[#3B1870] ring-2 ring-[#C4B5FD]';
              } else if (isFlag) {
                cellClass = 'bg-[#FEF7E0] text-[#8A5A00] border-[#F5C344]';
              } else if (isPractice && isAnswered) {
                cellClass = isRight
                  ? 'bg-[#ECFDF5] text-[#065F46] border-[#6EE7B7]'
                  : 'bg-[#FDF2F8] text-[#9D174D] border-[#F9A8D4]';
              } else if (isAnswered) {
                cellClass = 'bg-[#EDE8F8] text-[#2E1259] border-[#C4B5FD]';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => handleGoIndex(idx)}
                  aria-label={`${idx + 1}-savolga o‘tish`}
                  className={`h-10 rounded-lg border text-xs font-bold tabular-nums transition-colors cursor-pointer ${cellClass}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[#F1ECFA] text-[11px] text-[#736593] space-y-1">
            <p>Binafsha — joriy yoki javob berilgan</p>
            <p>Sariq — belgilab qo‘yilgan savol</p>
            <button
              type="button"
              onClick={onExit}
              className="mt-3 text-xs font-semibold text-[#6B5D8A] hover:text-[#2E1259] underline cursor-pointer block"
            >
              Saqlab chiqish (keyin davom ettirish)
            </button>
          </div>
        </aside>
      </div>

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-[#210B42]/45 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="submit-modal-title"
            className="bg-white rounded-2xl border border-[#EAE3F7] max-w-md w-full p-6 space-y-5 shadow-xl"
          >
            <h2 id="submit-modal-title" className="font-display text-xl font-bold text-[#210B42]">
              Testni yakunlaysizmi?
            </h2>
            <p className="text-sm text-[#5A4C78] leading-relaxed tabular-nums">
              Siz <strong>{orderedQuestions.length}</strong> ta savoldan{' '}
              <strong>{answeredCount}</strong> tasiga javob berdingiz.
              {orderedQuestions.length - answeredCount > 0 &&
                ` ${orderedQuestions.length - answeredCount} ta savol javobsiz qolgan.`}
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                disabled={submitting}
                className="px-4 py-2.5 rounded-xl bg-[#F6F3FC] text-[#3B1870] text-sm font-semibold hover:bg-[#EDE8F8] cursor-pointer"
              >
                Qaytish
              </button>
              <button
                type="button"
                onClick={handleFinish}
                disabled={submitting}
                className="px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Hisoblanmoqda...' : 'Natijani ko‘rish'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
