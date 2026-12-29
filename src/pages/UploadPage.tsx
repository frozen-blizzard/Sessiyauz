import React, { useRef, useState } from 'react';
import { AlertCircle, FileText, FileUp, Image as ImageIcon, Trash2 } from 'lucide-react';
import { detectFileKind, formatFileSize } from '../utils/quizLogic';

interface UploadPageProps {
  onStartProcessing: (files: File[], subject: string) => void;
  isGuest?: boolean;
  onRequestSignIn?: () => void;
}

const ACCEPTED_EXTENSIONS = '.pdf,.docx,.txt,.pptx,.jpg,.jpeg,.png';
const MAX_DIRECT_UPLOAD_MB = Math.max(
  1,
  Number(import.meta.env.VITE_MAX_UPLOAD_MB as string | undefined) || 4
);
const MAX_DIRECT_UPLOAD_BYTES = MAX_DIRECT_UPLOAD_MB * 1024 * 1024;
const MAX_TEXT_DOC_BYTES = 20 * 1024 * 1024;

export function UploadPage({ onStartProcessing, isGuest = false, onRequestSignIn }: UploadPageProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [subject, setSubject] = useState('');
  const [dragging, setDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const addFiles = (incoming: FileList | File[]) => {
    setValidationError(null);
    const list = Array.from(incoming);
    const valid: File[] = [];
    const rejected: string[] = [];

    for (const file of list) {
      const kind = detectFileKind(file.name, file.type);
      const isDirectOcrFormat = kind === 'pdf' || kind === 'jpg' || kind === 'png';
      if (kind === 'other') {
        rejected.push(file.name);
      } else if (isDirectOcrFormat && file.size > MAX_DIRECT_UPLOAD_BYTES) {
        rejected.push(`${file.name} (${MAX_DIRECT_UPLOAD_MB} MB dan katta)`);
      } else if (!isDirectOcrFormat && file.size > MAX_TEXT_DOC_BYTES) {
        rejected.push(`${file.name} (20 MB dan katta)`);
      } else {
        valid.push(file);
      }
    }

    if (rejected.length > 0) {
      setValidationError(
        `Quyidagi fayllar qabul qilinmadi: ${rejected.join(', ')}. PDF, JPG va PNG fayllar ${MAX_DIRECT_UPLOAD_MB} MB gacha, TXT, DOCX va PPTX hujjatlar esa 20 MB gacha yuklanadi.`
      );
    }

    if (valid.length > 0) {
      setSelectedFiles((prev) => {
        const existingKeys = new Set(prev.map((f) => `${f.name}-${f.size}`));
        const unique = valid.filter((f) => !existingKeys.has(`${f.name}-${f.size}`));
        return [...prev, ...unique];
      });
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      setValidationError('Davom etish uchun kamida bitta fayl tanlang.');
      return;
    }
    onStartProcessing(selectedFiles, subject.trim() || 'Umumiy fan');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight">
          Hujjat yuklash
        </h1>
        <p className="text-sm text-[#5A4C78] mt-1.5 leading-relaxed">
          Imtihon savollaringiz joylashgan fayllarni yuklang. Bir nechta faylni birdaniga
          tanlashingiz mumkin.
        </p>
      </div>

      {isGuest && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#FEF7E0] border border-[#F5C344]/60 text-xs text-[#7A4F00]"
        >
          <p className="leading-relaxed">
            Hujjatlardan AI orqali savol ajratish uchun Google yoki tasdiqlangan elektron pochta
            orqali kiring. Mehmon rejimida kutubxona va mahalliy mashqlar to‘liq ishlaydi.
          </p>
          {onRequestSignIn && (
            <button
              type="button"
              onClick={onRequestSignIn}
              className="shrink-0 px-4 py-2 rounded-xl bg-[#3B1870] text-white text-xs font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer whitespace-nowrap"
            >
              Google bilan kirish
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-6 space-y-5">
          <div>
            <label
              htmlFor="subject-input"
              className="block text-sm font-semibold text-[#210B42] mb-1.5"
            >
              Fan nomi
            </label>
            <input
              id="subject-input"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Masalan: Oliy matematika, Ma’lumotlar bazasi, Iqtisodiyot..."
              className="w-full px-4 py-2.5 rounded-xl border border-[#D8CEEE] bg-[#FAF9FE] text-sm text-[#210B42] placeholder:text-[#9688B5] focus:bg-white focus:border-[#6333B5] focus:outline-none transition-colors"
            />
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
              dragging
                ? 'border-[#4A1F91] bg-[#EDE8F8]/60'
                : 'border-[#CFC4E8] bg-[#FAF9FE] hover:border-[#7E51D1]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPTED_EXTENSIONS}
              onChange={(e) => {
                if (e.target.files?.length) {
                  addFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
              aria-label="Hujjat fayllarini tanlash"
            />

            <div className="w-14 h-14 rounded-2xl bg-[#EDE8F8] text-[#4A1F91] flex items-center justify-center mx-auto mb-4">
              <FileUp className="w-7 h-7" />
            </div>

            <h2 className="font-display text-base font-bold text-[#210B42]">
              Fayllarni shu yerga tashlang
            </h2>
            <p className="text-xs text-[#6B5D8A] mt-1.5 mb-5">
              PDF, JPG, PNG ({MAX_DIRECT_UPLOAD_MB} MB gacha, OCR bilan) · DOCX, TXT, PPTX (20 MB gacha, qismlarga bo‘lib o‘qiladi)
            </p>

            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="px-5 py-2.5 rounded-xl bg-white border border-[#CFC4E8] text-[#3B1870] text-sm font-semibold hover:bg-[#EDE8F8] transition-colors cursor-pointer"
            >
              Kompyuterdan tanlash
            </button>
          </div>

          {validationError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-[#9D174D] text-xs leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          {selectedFiles.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#5A4C78] tabular-nums">
                Tanlangan fayllar ({selectedFiles.length})
              </p>
              <div className="divide-y divide-[#F1ECFA] border border-[#EAE3F7] rounded-xl overflow-hidden">
                {selectedFiles.map((file, idx) => {
                  const kind = detectFileKind(file.name, file.type);
                  const isImage = kind === 'jpg' || kind === 'png';
                  return (
                    <div
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 bg-white"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-[#F6F3FC] text-[#4A1F91] flex items-center justify-center shrink-0">
                          {isImage ? (
                            <ImageIcon className="w-4 h-4" />
                          ) : (
                            <FileText className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#210B42] truncate">{file.name}</p>
                          <p className="text-xs text-[#8373A5] tabular-nums">
                            {kind.toUpperCase()} · {formatFileSize(file.size)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        aria-label={`O‘chirish: ${file.name}`}
                        className="p-2 rounded-lg text-[#8373A5] hover:bg-[#FDF2F8] hover:text-[#BE185D] transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-[#736593]">
              Savollar o‘zgartirilmasdan asl holida ajratib olinadi.
            </p>
            <button
              type="button"
              onClick={() => {
                const sample = [
                  'Algoritmlar va ma’lumotlar tuzilmasi — Namuna',
                  '',
                  '1. Ikkilik qidiruv (Binary Search) algoritmining eng yomon holatdagi vaqt murakkabligi qancha?',
                  'A) O(n)',
                  'B) O(log n)',
                  'C) O(n log n)',
                  'D) O(1)',
                  'Javob: B',
                  '',
                  '2. FIFO (First In First Out) tamoyili asosida ishlaydigan tuzilma qaysi?',
                  'A) Stack (Stek)',
                  'B) Tree (Daraxt)',
                  'C) Queue (Navbat)',
                  'D) Graph (Graf)',
                  'Javob: C',
                ].join('\n');
                const blob = new Blob([sample], { type: 'text/plain;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'sessiya_uz_namuna_test.txt';
                link.click();
                URL.revokeObjectURL(url);
              }}
              className="text-xs font-semibold text-[#4A1F91] hover:underline cursor-pointer"
            >
              Namuna fayl formatini yuklab olish (.txt)
            </button>
          </div>
          <button
            type="submit"
            disabled={selectedFiles.length === 0}
            className="px-6 py-3 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Tahlil qilishni boshlash
          </button>
        </div>
      </form>
    </div>
  );
}
