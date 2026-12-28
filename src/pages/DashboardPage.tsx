import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  FileUp,
  Play,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AppPage,
  GeneratedTest,
  StudyDocument,
  TestAttempt,
  UserProfile,
} from '../types/models';
import { formatDateUz } from '../utils/quizLogic';

interface DashboardPageProps {
  profile: UserProfile;
  documents: StudyDocument[];
  tests: GeneratedTest[];
  attempts: TestAttempt[];
  onNavigate: (page: AppPage) => void;
  onOpenDocument: (doc: StudyDocument) => void;
  onResumeAttempt: (attempt: TestAttempt) => void;
  onStartTest: (test: GeneratedTest) => void;
}

export function DashboardPage({
  profile,
  documents,
  tests,
  attempts,
  onNavigate,
  onOpenDocument,
  onResumeAttempt,
  onStartTest,
}: DashboardPageProps) {
  const completedAttempts = attempts.filter((a) => a.status === 'completed');
  const inProgressAttempt = attempts.find((a) => a.status === 'in_progress');
  const totalQuestions = documents.reduce((sum, d) => sum + d.questionCount, 0);
  const averageScore =
    completedAttempts.length > 0
      ? Math.round(
          completedAttempts.reduce((sum, a) => sum + a.scorePercent, 0) /
            completedAttempts.length
        )
      : 0;

  const chartData = [...completedAttempts]
    .reverse()
    .slice(-10)
    .map((a, idx) => ({
      name: `${idx + 1}-urinish`,
      score: a.scorePercent,
      title: a.testTitle,
    }));

  const firstName =
    profile.userId === 'guest_local'
      ? 'Talaba'
      : profile.displayName.split(' ')[0] || 'Talaba';

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight">
            Salom, {firstName}!
          </h1>
          <p className="text-sm text-[#5A4C78] mt-1">
            Yukla. Mashq qil. G‘alaba qozon — bugungi sessiya tayyorgarligingiz holati.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <FileUp className="w-4 h-4" />
          <span>Yangi fayl yuklash</span>
        </button>
      </div>

      {/* Continue Unfinished Attempt Banner */}
      {inProgressAttempt && (
        <div className="rounded-2xl bg-[#2E1259] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#FDE68A]">Yakunlanmagan test</p>
            <h2 className="font-display text-lg font-bold">{inProgressAttempt.testTitle}</h2>
            <p className="text-xs text-[#E2D9F4] tabular-nums">
              {Object.keys(inProgressAttempt.answers).length} / {inProgressAttempt.totalQuestions} savolga javob berilgan
              {' · '}
              {inProgressAttempt.mode === 'exam' ? 'Imtihon rejimi' : 'Mashq rejimi'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onResumeAttempt(inProgressAttempt)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#F5C344] text-[#210B42] text-sm font-bold hover:bg-[#F7CF63] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4" />
            <span>Davom ettirish</span>
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5">
          <div className="flex items-center gap-2 text-xs text-[#736593] mb-2">
            <FileText className="w-4 h-4 text-[#6333B5]" />
            <span>Yuklangan hujjatlar</span>
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tabular-nums">
            {documents.length}
          </p>
        </div>

        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5">
          <div className="flex items-center gap-2 text-xs text-[#736593] mb-2">
            <CheckCircle2 className="w-4 h-4 text-[#6333B5]" />
            <span>Jami savollar</span>
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tabular-nums">
            {totalQuestions}
          </p>
        </div>

        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5">
          <div className="flex items-center gap-2 text-xs text-[#736593] mb-2">
            <BookOpen className="w-4 h-4 text-[#E25C9C]" />
            <span>Tugatilgan urinishlar</span>
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tabular-nums">
            {completedAttempts.length}
          </p>
        </div>

        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-5">
          <div className="flex items-center gap-2 text-xs text-[#736593] mb-2">
            <TrendingUp className="w-4 h-4 text-[#B97706]" />
            <span>O‘rtacha natija</span>
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tabular-nums">
            {averageScore}%
          </p>
        </div>
      </div>

      {/* Main Grid: Recent Documents + Performance Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#EAE3F7] rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-[#210B42]">
              So‘nggi hujjatlar
            </h2>
            {documents.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="text-xs font-semibold text-[#4A1F91] hover:underline cursor-pointer"
              >
                Barchasi
              </button>
            )}
          </div>

          {documents.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#EDE8F8] text-[#4A1F91] flex items-center justify-center mx-auto">
                <FileUp className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-[#210B42]">
                Hali birorta hujjat yuklanmagan
              </p>
              <p className="text-xs text-[#6B5D8A] max-w-sm mx-auto leading-relaxed">
                PDF, DOCX, TXT, PPTX yoki rasm ko‘rinishidagi savollar faylini yuklang —
                biz uni darhol interaktiv testga aylantiramiz.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#EDE8F8] text-[#3B1870] text-xs font-semibold hover:bg-[#DFD6FB] transition-colors cursor-pointer mt-2"
              >
                <span>Birinchi hujjatni yuklash</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#F1ECFA]">
              {documents.slice(0, 5).map((doc) => (
                <div
                  key={doc.id}
                  className="py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenDocument(doc)}
                      className="text-sm font-semibold text-[#210B42] hover:text-[#4A1F91] truncate block text-left cursor-pointer"
                    >
                      {doc.fileName}
                    </button>
                    <p className="text-xs text-[#736593] mt-0.5 tabular-nums">
                      {doc.subject || 'Fan belgilanmagan'} · {doc.verifiedCount}/{doc.questionCount} tasdiqlangan · {formatDateUz(doc.updatedAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDocument(doc)}
                    className="px-3 py-1.5 rounded-lg bg-[#F6F3FC] text-[#3B1870] text-xs font-semibold hover:bg-[#EDE8F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {doc.verifiedCount < doc.questionCount ? 'Tekshirish' : 'Test tuzish'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-[#EAE3F7] rounded-2xl p-6 flex flex-col">
          <h2 className="font-display text-lg font-bold text-[#210B42] mb-4">
            Natijalar dinamikasi
          </h2>

          {chartData.length < 1 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <Clock className="w-8 h-8 text-[#C4B5FD] mb-2" />
              <p className="text-sm font-medium text-[#5A4C78]">
                Hali tugatilgan urinishlar yo‘q
              </p>
              <p className="text-xs text-[#8373A5] mt-1 max-w-xs">
                Birinchi testni yakunlaganingizdan so‘ng bu yerda o‘sish grafigi paydo bo‘ladi.
              </p>
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6333B5" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#6333B5" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAF8" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#736593' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#736593' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => [`${val}%`, 'Natija']}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E5DDF5',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#4A1F91"
                    strokeWidth={2.5}
                    fill="url(#scoreGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Saved Tests */}
      {tests.length > 0 && (
        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-[#210B42]">
              Tez boshlash uchun testlar
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="text-xs font-semibold text-[#4A1F91] hover:underline cursor-pointer"
            >
              Kutubxonani ochish
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tests.slice(0, 3).map((test) => (
              <div
                key={test.id}
                className="p-4 rounded-xl bg-[#FAF9FE] border border-[#EAE3F7] flex flex-col justify-between gap-4"
              >
                <div>
                  <h3 className="text-sm font-bold text-[#210B42] line-clamp-2">{test.title}</h3>
                  <p className="text-xs text-[#736593] mt-1 tabular-nums">
                    {test.subject || 'Umumiy fan'} · {test.questionCount} savol ·{' '}
                    {test.attemptCount > 0 ? `Oxirgi: ${test.lastScorePercent}%` : 'Yangi'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onStartTest(test)}
                  className="inline-flex items-center justify-center gap-2 w-full px-3.5 py-2 rounded-lg bg-[#3B1870] text-white text-xs font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Testni boshlash</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
