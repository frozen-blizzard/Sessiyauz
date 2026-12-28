import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MinusCircle,
  RotateCcw,
  Target,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { QuestionItem, TestAttempt } from '../types/models';
import { formatDateUz, formatDurationUz } from '../utils/quizLogic';

interface ResultsPageProps {
  attempt: TestAttempt;
  allAttemptsForTest: TestAttempt[];
  questions: QuestionItem[];
  onRetryEntire: () => void;
  onRetryWrongOnly: (wrongIds: string[]) => void;
  onOpenAttempt: (attempt: TestAttempt) => void;
  onBackToLibrary: () => void;
}

export function ResultsPage({
  attempt,
  allAttemptsForTest,
  questions,
  onRetryEntire,
  onRetryWrongOnly,
  onOpenAttempt,
  onBackToLibrary,
}: ResultsPageProps) {
  const [filter, setFilter] = useState<'all' | 'incorrect' | 'unanswered'>('all');

  const questionMap = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const reviewItems = useMemo(() => {
    return attempt.questionIds
      .map((id) => {
        const q = questionMap.get(id);
        if (!q) return null;
        const chosen = (attempt.answers[id] || '').trim();
        const correct = q.finalAnswerId.trim();
        const state = !chosen
          ? ('unanswered' as const)
          : chosen.toUpperCase() === correct.toUpperCase()
          ? ('correct' as const)
          : ('incorrect' as const);
        return { q, chosen, correct, state };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [attempt, questionMap]);

  const wrongIds = useMemo(
    () => reviewItems.filter((item) => item.state !== 'correct').map((item) => item.q.id),
    [reviewItems]
  );

  const visibleItems = useMemo(() => {
    if (filter === 'all') return reviewItems;
    return reviewItems.filter((i) => i.state === filter);
  }, [reviewItems, filter]);

  const historyChart = useMemo(() => {
    return [...allAttemptsForTest]
      .filter((a) => a.status === 'completed')
      .reverse()
      .slice(-8)
      .map((a, idx) => ({
        name: `#${idx + 1}`,
        score: a.scorePercent,
      }));
  }, [allAttemptsForTest]);

  const verdict =
    attempt.scorePercent >= 85
      ? 'Ajoyib natija!'
      : attempt.scorePercent >= 65
      ? 'Yaxshi tayyorgarlik!'
      : 'Yana biroz mashq qilish kerak';

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToLibrary}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5A4C78] hover:text-[#2E1259] mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kutubxonaga qaytish</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight">
            {verdict}
          </h1>
          <p className="text-sm text-[#5A4C78] mt-1">
            {attempt.testTitle} · {attempt.subject} · {formatDateUz(attempt.updatedAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {wrongIds.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryWrongOnly(wrongIds)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-[#9D174D] text-sm font-semibold hover:bg-[#FCE7F3] transition-colors cursor-pointer"
            >
              <Target className="w-4 h-4" />
              <span>Faqat xatolarni mashq qilish ({wrongIds.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRetryEntire}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Qayta ishlash</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="bg-[#2E1259] text-white rounded-2xl p-5 col-span-2 md:col-span-1">
          <p className="text-xs text-[#E2D9F4]">Umumiy ball</p>
          <p className="font-display text-3xl font-extrabold mt-1 tabular-nums text-[#F5C344]">
            {attempt.scorePercent}%
          </p>
        </div>

        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5">
          <p className="text-xs text-[#736593]">Jami savol</p>
          <p className="font-display text-2xl font-extrabold text-[#210B42] mt-1 tabular-nums">
            {attempt.totalQuestions}
          </p>
        </div>

        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5">
          <p className="text-xs text-[#059669] flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            To‘g‘ri
          </p>
          <p className="font-display text-2xl font-extrabold text-[#065F46] mt-1 tabular-nums">
            {attempt.correctCount}
          </p>
        </div>

        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5">
          <p className="text-xs text-[#BE185D] flex items-center gap-1">
            <XCircle className="w-3.5 h-3.5" />
            Noto‘g‘ri
          </p>
          <p className="font-display text-2xl font-extrabold text-[#9D174D] mt-1 tabular-nums">
            {attempt.incorrectCount}
          </p>
        </div>

        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5">
          <p className="text-xs text-[#736593] flex items-center gap-1">
            <MinusCircle className="w-3.5 h-3.5" />
            Javobsiz
          </p>
          <p className="font-display text-2xl font-extrabold text-[#5A4C78] mt-1 tabular-nums">
            {attempt.unansweredCount}
          </p>
        </div>

        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5">
          <p className="text-xs text-[#736593] flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            Sarflangan vaqt
          </p>
          <p className="font-mono text-xl font-bold text-[#210B42] mt-1.5 tabular-nums">
            {formatDurationUz(attempt.timeSpentSeconds)}
          </p>
        </div>
      </div>

      {/* History chart + Previous attempts */}
      {historyChart.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#EAE3F7] rounded-2xl p-6">
            <h2 className="font-display text-base font-bold text-[#210B42] mb-4">
              Ushbu test bo‘yicha urinishlar tarixi
            </h2>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={historyChart} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAF8" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#736593' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#736593' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => [`${val}%`, 'Natija']}
                    contentStyle={{ borderRadius: '12px', border: '1px solid #E5DDF5', fontSize: '12px' }}
                  />
                  <Bar dataKey="score" fill="#4A1F91" radius={[8, 8, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#EAE3F7] rounded-2xl p-6">
            <h2 className="font-display text-base font-bold text-[#210B42] mb-3">
              Avvalgi urinishlar
            </h2>
            <div className="divide-y divide-[#F1ECFA] max-h-48 overflow-y-auto">
              {allAttemptsForTest
                .filter((a) => a.status === 'completed')
                .map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onOpenAttempt(a)}
                    className={`w-full py-2.5 px-2 rounded-lg flex items-center justify-between text-left text-xs transition-colors cursor-pointer ${
                      a.id === attempt.id ? 'bg-[#EDE8F8]' : 'hover:bg-[#FAF9FE]'
                    }`}
                  >
                    <span className="text-[#4B3D6B]">
                      {formatDateUz(a.updatedAt)} · {a.mode === 'exam' ? 'Imtihon' : 'Mashq'}
                    </span>
                    <span className="font-bold text-[#210B42] tabular-nums">
                      {a.scorePercent}% ({a.correctCount}/{a.totalQuestions})
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Detailed Answer Review */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[#210B42]">
            Javoblar tahlili
          </h2>

          <div className="flex items-center gap-1 p-1 bg-white border border-[#EAE3F7] rounded-xl">
            {(
              [
                { id: 'all', label: `Barchasi (${reviewItems.length})` },
                { id: 'incorrect', label: `Xatolar (${attempt.incorrectCount})` },
                { id: 'unanswered', label: `Javobsiz (${attempt.unansweredCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id ? 'bg-[#3B1870] text-white' : 'text-[#5A4C78] hover:bg-[#F6F3FC]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {visibleItems.map(({ q, chosen, correct, state }, idx) => (
            <div
              key={q.id}
              className="bg-white border border-[#EAE3F7] rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#736593] tabular-nums">
                  Savol #{idx + 1} · {q.source === 'ai_generated' ? 'AI yaratgan savol' : 'Hujjatdan olingan'}
                </span>
                {state === 'correct' && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#059669]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> To‘g‘ri
                  </span>
                )}
                {state === 'incorrect' && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#BE185D]">
                    <XCircle className="w-3.5 h-3.5" /> Noto‘g‘ri
                  </span>
                )}
                {state === 'unanswered' && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#736593]">
                    <MinusCircle className="w-3.5 h-3.5" /> Javobsiz
                  </span>
                )}
              </div>

              <p className="text-sm font-semibold text-[#210B42] leading-relaxed">{q.text}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {q.options.map((opt) => {
                  const isCorrect = opt.id.toUpperCase() === correct.toUpperCase();
                  const isChosen = opt.id.toUpperCase() === chosen.toUpperCase();
                  let style = 'bg-[#FAF9FE] border-[#EAE3F7] text-[#4B3D6B]';
                  if (isCorrect) style = 'bg-[#ECFDF5] border-[#6EE7B7] text-[#065F46] font-semibold';
                  else if (isChosen) style = 'bg-[#FDF2F8] border-[#F9A8D4] text-[#9D174D] font-semibold';

                  return (
                    <div key={opt.id} className={`p-3 rounded-xl border ${style}`}>
                      {opt.id}) {opt.text}
                    </div>
                  );
                })}
              </div>

              {(q.explanation || q.aiExplanation) && (
                <p className="text-xs text-[#5A4C78] bg-[#FAF9FE] rounded-xl px-3.5 py-2.5 leading-relaxed">
                  {q.explanation || q.aiExplanation}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
