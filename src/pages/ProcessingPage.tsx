import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type { StudyDocument } from '../types/models';
import { formatFileSize } from '../utils/quizLogic';

export interface ProcessingTaskItem {
  id: string;
  fileName: string;
  fileSize: number;
  status: 'queued' | 'processing' | 'done' | 'error';
  message?: string;
  document?: StudyDocument;
  warnings?: string[];
  progressLabel?: string;
}

interface ProcessingPageProps {
  tasks: ProcessingTaskItem[];
  onOpenDocument: (doc: StudyDocument) => void;
  onRetryUpload: () => void;
  onGoLibrary: () => void;
}

export function ProcessingPage({
  tasks,
  onOpenDocument,
  onRetryUpload,
  onGoLibrary,
}: ProcessingPageProps) {
  const isRunning = tasks.some((t) => t.status === 'queued' || t.status === 'processing');
  const completedDocs = tasks.filter((t) => t.status === 'done' && t.document).map((t) => t.document!);
  const errorCount = tasks.filter((t) => t.status === 'error').length;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight">
          Hujjatlarni qayta ishlash
        </h1>
        <p className="text-sm text-[#5A4C78] mt-1.5 leading-relaxed">
          {isRunning
            ? 'Fayllar o‘qilmoqda, OCR va savollarni ajratib olish jarayoni davom etmoqda...'
            : 'Qayta ishlash yakunlandi. Natijalarni tekshirib, javob belgilash bosqichiga o‘ting.'}
        </p>
      </div>

      <div className="bg-white border border-[#EAE3F7] rounded-2xl divide-y divide-[#F1ECFA] overflow-hidden">
        {tasks.map((task) => (
          <div key={task.id} className="p-5 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#F6F3FC] text-[#4A1F91] flex items-center justify-center shrink-0">
                  {task.status === 'processing' || task.status === 'queued' ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : task.status === 'done' ? (
                    <CheckCircle2 className="w-5 h-5 text-[#059669]" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-[#BE185D]" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#210B42] truncate">{task.fileName}</p>
                  <p className="text-xs text-[#736593] mt-0.5 tabular-nums">
                    {formatFileSize(task.fileSize)}
                    {' · '}
                    {task.status === 'queued' && 'Navbatda'}
                    {task.status === 'processing' && (task.progressLabel || 'Tahlil qilinmoqda...')}
                    {task.status === 'done' && task.document && `${task.document.questionCount} ta savol ajratildi`}
                    {task.status === 'error' && 'Qayta ishlanmadi'}
                  </p>
                </div>
              </div>

              {task.status === 'done' && task.document && (
                <button
                  type="button"
                  onClick={() => onOpenDocument(task.document!)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B1870] text-white text-xs font-semibold hover:bg-[#2E1259] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Javoblarni tekshirish</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {task.status === 'done' && task.document && (
              <div className="pl-13 text-xs text-[#5A4C78] flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  {task.document.hasOriginalAnswerKey
                    ? 'Hujjatda mavjud javoblar kaliti aniqlandi'
                    : 'Hujjatda tayyor javob kaliti topilmadi'}
                </span>
                {task.warnings && task.warnings.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#B97706]">{task.warnings[0]}</span>
                  </>
                )}
              </div>
            )}

            {task.status === 'error' && (
              <div className="p-3.5 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-xs text-[#9D174D] leading-relaxed">
                {task.message || 'Faylni qayta ishlab bo‘lmadi.'}
              </div>
            )}
          </div>
        ))}

        {tasks.length === 0 && (
          <div className="p-10 text-center space-y-2">
            <FileText className="w-8 h-8 text-[#C4B5FD] mx-auto" />
            <p className="text-sm font-medium text-[#5A4C78]">Faol qayta ishlash vazifalari yo‘q</p>
          </div>
        )}
      </div>

      {!isRunning && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onRetryUpload}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#D8CEEE] text-[#3B1870] text-sm font-semibold hover:bg-[#F4EFFC] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Boshqa fayl yuklash</span>
            </button>
            {errorCount > 0 && (
              <span className="text-xs text-[#9D174D]">
                {errorCount} ta faylda xatolik yuz berdi
              </span>
            )}
          </div>

          {completedDocs.length > 0 ? (
            <button
              type="button"
              onClick={() => onOpenDocument(completedDocs[0])}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer"
            >
              <span>Javoblarni belgilashga o‘tish</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoLibrary}
              className="px-5 py-2.5 rounded-xl bg-[#EDE8F8] text-[#3B1870] text-sm font-semibold hover:bg-[#DFD6FB] transition-colors cursor-pointer"
            >
              Kutubxonaga qaytish
            </button>
          )}
        </div>
      )}
    </div>
  );
}
