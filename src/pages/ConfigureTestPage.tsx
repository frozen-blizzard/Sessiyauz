import React, { useState } from 'react';
import { ArrowLeft, BookOpen, Clock, Play, Shuffle } from 'lucide-react';
import type { QuestionItem, StudyDocument, TestMode } from '../types/models';
import { countVerifiedQuestions } from '../utils/quizLogic';

export interface TestConfigDraft {
  title: string;
  subject: string;
  questionCount: number;
  timeLimitMinutes: number;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  mode: TestMode;
}

interface ConfigureTestPageProps {
  document: StudyDocument;
  questions: QuestionItem[];
  onBackToVerify: () => void;
  onCreateAndStart: (config: TestConfigDraft) => Promise<void>;
}

export function ConfigureTestPage({
  document,
  questions,
  onBackToVerify,
  onCreateAndStart,
}: ConfigureTestPageProps) {
  const verifiedTotal = countVerifiedQuestions(questions);
  const maxSelectable = Math.min(verifiedTotal, 200);
  const [title, setTitle] = useState(
    `${document.subject || 'Fan'} — ${document.fileName.replace(/\.[^.]+$/, '')}`
  );
  const [subject, setSubject] = useState(document.subject || 'Umumiy fan');
  const [questionCount, setQuestionCount] = useState(Math.min(maxSelectable || 1, 20));
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(Math.max(5, Math.min(maxSelectable * 1, 30)));
  const [randomizeQuestions, setRandomizeQuestions] = useState(true);
  const [randomizeOptions, setRandomizeOptions] = useState(true);
  const [mode, setMode] = useState<TestMode>('practice');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifiedTotal === 0) {
      setError('Avval kamida bitta savolning to‘g‘ri javobini tasdiqlang.');
      return;
    }
    if (!title.trim()) {
      setError('Test nomini kiriting.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onCreateAndStart({
        title: title.trim(),
        subject: subject.trim() || 'Umumiy fan',
        questionCount: Math.max(1, Math.min(maxSelectable, questionCount)),
        timeLimitMinutes: mode === 'exam' ? Math.max(1, timeLimitMinutes) : Math.max(0, timeLimitMinutes),
        randomizeQuestions,
        randomizeOptions,
        mode,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test yaratishda xatolik yuz berdi.');
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <button
          type="button"
          onClick={onBackToVerify}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5A4C78] hover:text-[#2E1259] mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Javob tekshiruviga qaytish</span>
        </button>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight">
          Test sozlamalari
        </h1>
        <p className="text-sm text-[#5A4C78] mt-1 tabular-nums">
          Tasdiqlangan savollar bazasi: {verifiedTotal} ta savol (jami {questions.length} ta)
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-[#EAE3F7] rounded-2xl p-6 sm:p-8 space-y-6">
        {error && (
          <div role="alert" className="p-3.5 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-xs text-[#9D174D]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="test-title" className="block text-sm font-semibold text-[#210B42] mb-1.5">
              Test nomi
            </label>
            <input
              id="test-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[#D8CEEE] text-sm text-[#210B42]"
            />
          </div>
          <div>
            <label htmlFor="test-subject" className="block text-sm font-semibold text-[#210B42] mb-1.5">
              Fan
            </label>
            <input
              id="test-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[#D8CEEE] text-sm text-[#210B42]"
            />
          </div>
        </div>

        {/* Mode selection */}
        <div className="space-y-2">
          <p className="text-sm font-semibold text-[#210B42]">Test rejimi</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode('practice')}
              className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                mode === 'practice'
                  ? 'bg-[#EDE8F8] border-[#6333B5]'
                  : 'bg-[#FAF9FE] border-[#EAE3F7] hover:border-[#C4B5FD]'
              }`}
            >
              <div className="flex items-center gap-2 font-display text-sm font-bold text-[#210B42]">
                <BookOpen className="w-4 h-4 text-[#4A1F91]" />
                <span>Mashq rejimi</span>
              </div>
              <p className="text-xs text-[#5A4C78] mt-1.5 leading-relaxed">
                Har bir javobdan keyin natija va tushuntirish darhol ko‘rsatiladi.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode('exam')}
              className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                mode === 'exam'
                  ? 'bg-[#EDE8F8] border-[#6333B5]'
                  : 'bg-[#FAF9FE] border-[#EAE3F7] hover:border-[#C4B5FD]'
              }`}
            >
              <div className="flex items-center gap-2 font-display text-sm font-bold text-[#210B42]">
                <Clock className="w-4 h-4 text-[#B97706]" />
                <span>Imtihon rejimi</span>
              </div>
              <p className="text-xs text-[#5A4C78] mt-1.5 leading-relaxed">
                Taymer ishlaydi, javoblar yakungacha yashiriladi, natija oxirida chiqadi.
              </p>
            </button>
          </div>
        </div>

        {/* Sliders / Numeric Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="q-count" className="text-sm font-semibold text-[#210B42]">
                Savollar soni
              </label>
              <span className="text-sm font-bold text-[#4A1F91] tabular-nums">
                {Math.min(questionCount, Math.max(1, maxSelectable))} / {maxSelectable}
              </span>
            </div>
            <input
              id="q-count"
              type="range"
              min={1}
              max={Math.max(1, maxSelectable)}
              value={Math.min(questionCount, Math.max(1, maxSelectable))}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="w-full accent-[#4A1F91]"
            />
            {verifiedTotal > 200 && (
              <p className="text-[11px] text-[#6B5D8A] mt-1">
                Bitta urinishda ko‘pi bilan 200 ta tasdiqlangan savol tanlanadi.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="time-limit" className="block text-sm font-semibold text-[#210B42] mb-1.5">
              Vaqt chegarasi (daqiqa, 0 = cheklovsiz)
            </label>
            <input
              id="time-limit"
              type="number"
              min={mode === 'exam' ? 1 : 0}
              max={240}
              value={timeLimitMinutes}
              onChange={(e) => setTimeLimitMinutes(Math.max(0, Math.min(240, Number(e.target.value) || 0)))}
              className="w-full px-4 py-2 rounded-xl border border-[#D8CEEE] text-sm text-[#210B42] tabular-nums"
            />
          </div>
        </div>

        {/* Toggles */}
        <div className="space-y-3 pt-2 border-t border-[#F1ECFA]">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="flex items-center gap-2.5 text-sm text-[#210B42]">
              <Shuffle className="w-4 h-4 text-[#6333B5]" />
              Savollar tartibini aralashtirish
            </span>
            <input
              type="checkbox"
              checked={randomizeQuestions}
              onChange={(e) => setRandomizeQuestions(e.target.checked)}
              className="w-5 h-5 accent-[#4A1F91]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="flex items-center gap-2.5 text-sm text-[#210B42]">
              <Shuffle className="w-4 h-4 text-[#6333B5]" />
              Javob variantlari tartibini aralashtirish
            </span>
            <input
              type="checkbox"
              checked={randomizeOptions}
              onChange={(e) => setRandomizeOptions(e.target.checked)}
              className="w-5 h-5 accent-[#4A1F91]"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting || verifiedTotal === 0}
          className="w-full flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#3B1870] text-white text-sm font-bold hover:bg-[#2E1259] disabled:opacity-45 transition-colors cursor-pointer"
        >
          <Play className="w-4 h-4" />
          <span>{submitting ? 'Test tayyorlanmoqda...' : 'Testni boshlash'}</span>
        </button>
      </form>
    </div>
  );
}
