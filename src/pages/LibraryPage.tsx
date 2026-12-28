import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Edit3,
  FileText,
  FileUp,
  Play,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { GeneratedTest, StudyDocument, TestAttempt } from '../types/models';
import { formatDateUz, formatFileSize } from '../utils/quizLogic';

interface LibraryPageProps {
  documents: StudyDocument[];
  tests: GeneratedTest[];
  attempts: TestAttempt[];
  onUploadNew: () => void;
  onOpenDocument: (doc: StudyDocument) => void;
  onConfigureFromDocument: (doc: StudyDocument) => void;
  onDeleteDocument: (doc: StudyDocument) => Promise<void>;
  onStartTest: (test: GeneratedTest) => void;
  onRenameTest: (test: GeneratedTest, newTitle: string) => Promise<void>;
  onDeleteTest: (test: GeneratedTest) => Promise<void>;
  onResumeAttempt: (attempt: TestAttempt) => void;
  onViewAttemptResult: (attempt: TestAttempt) => void;
}

export function LibraryPage({
  documents,
  tests,
  attempts,
  onUploadNew,
  onOpenDocument,
  onConfigureFromDocument,
  onDeleteDocument,
  onStartTest,
  onRenameTest,
  onDeleteTest,
  onResumeAttempt,
  onViewAttemptResult,
}: LibraryPageProps) {
  const [tab, setTab] = useState<'tests' | 'documents' | 'history'>('tests');
  const [queryText, setQueryText] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    documents.forEach((d) => d.subject && set.add(d.subject));
    tests.forEach((t) => t.subject && set.add(t.subject));
    return ['all', ...Array.from(set)];
  }, [documents, tests]);

  const filteredTests = useMemo(() => {
    return tests.filter((t) => {
      const matchSubject = subjectFilter === 'all' || t.subject === subjectFilter;
      const matchQuery =
        !queryText.trim() ||
        t.title.toLowerCase().includes(queryText.toLowerCase()) ||
        t.subject.toLowerCase().includes(queryText.toLowerCase());
      return matchSubject && matchQuery;
    });
  }, [tests, subjectFilter, queryText]);

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      const matchSubject = subjectFilter === 'all' || d.subject === subjectFilter;
      const matchQuery =
        !queryText.trim() ||
        d.fileName.toLowerCase().includes(queryText.toLowerCase()) ||
        d.subject.toLowerCase().includes(queryText.toLowerCase());
      return matchSubject && matchQuery;
    });
  }, [documents, subjectFilter, queryText]);

  const unfinishedByTest = useMemo(() => {
    const map = new Map<string, TestAttempt>();
    attempts.forEach((a) => {
      if (a.status === 'in_progress' && !map.has(a.testId)) {
        map.set(a.testId, a);
      }
    });
    return map;
  }, [attempts]);

  const handleSaveRename = async (test: GeneratedTest) => {
    if (editingTitle.trim()) {
      await onRenameTest(test, editingTitle.trim());
    }
    setEditingTestId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight">
            Shaxsiy test kutubxonasi
          </h1>
          <p className="text-sm text-[#5A4C78] mt-1">
            Tasdiqlangan savol banklaringizdan qayta yuklamasdan foydalaning.
          </p>
        </div>
        <button
          type="button"
          onClick={onUploadNew}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <FileUp className="w-4 h-4" />
          <span>Yangi hujjat yuklash</span>
        </button>
      </div>

      {/* Tabs + Search + Subject Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-white border border-[#EAE3F7] rounded-xl w-fit">
          {(
            [
              { id: 'tests', label: `Testlar (${tests.length})` },
              { id: 'documents', label: `Hujjatlar (${documents.length})` },
              { id: 'history', label: `Natijalar tarixi (${attempts.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id ? 'bg-[#3B1870] text-white' : 'text-[#5A4C78] hover:bg-[#F6F3FC]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:flex-none sm:w-64">
            <Search className="w-4 h-4 text-[#8373A5] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Qidirish..."
              aria-label="Kutubxonadan qidirish"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#EAE3F7] text-xs text-[#210B42] focus:border-[#6333B5] focus:outline-none"
            />
          </div>

          {subjects.length > 2 && (
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Fan bo‘yicha filtrlash"
              className="px-3 py-2 rounded-xl bg-white border border-[#EAE3F7] text-xs text-[#210B42]"
            >
              {subjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub === 'all' ? 'Barcha fanlar' : sub}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Tests Tab */}
      {tab === 'tests' && (
        <div className="space-y-3">
          {filteredTests.length === 0 ? (
            <div className="bg-white border border-[#EAE3F7] rounded-2xl p-10 text-center space-y-3">
              <BookOpen className="w-8 h-8 text-[#C4B5FD] mx-auto" />
              <p className="text-sm font-semibold text-[#210B42]">Saqlangan testlar topilmadi</p>
              <p className="text-xs text-[#6B5D8A]">
                Hujjat yuklab javoblarni tasdiqlagach, testlaringiz shu yerda ko‘rinadi.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredTests.map((test) => {
                const unfinished = unfinishedByTest.get(test.id);
                const isEditing = editingTestId === test.id;
                const isConfirmingDelete = confirmDeleteId === test.id;

                return (
                  <div
                    key={test.id}
                    className="bg-white border border-[#EAE3F7] rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            className="flex-1 px-3 py-1.5 rounded-lg border border-[#6333B5] text-sm"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(test)}
                            aria-label="Nomni saqlash"
                            className="p-1.5 rounded-lg bg-[#3B1870] text-white cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTestId(null)}
                            aria-label="Bekor qilish"
                            className="p-1.5 rounded-lg bg-[#F6F3FC] text-[#5A4C78] cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <h3 className="font-display text-base font-bold text-[#210B42]">
                          {test.title}
                        </h3>
                      )}

                      <p className="text-xs text-[#736593] tabular-nums">
                        {test.subject || 'Umumiy fan'} · {test.questionCount} savol ·{' '}
                        {test.mode === 'exam' ? 'Imtihon' : 'Mashq'}
                        {test.attemptCount > 0 ? ` · Oxirgi natija: ${test.lastScorePercent}%` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#F1ECFA]">
                      <div className="flex items-center gap-2">
                        {unfinished ? (
                          <button
                            type="button"
                            onClick={() => onResumeAttempt(unfinished)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5C344] text-[#210B42] text-xs font-bold hover:bg-[#F7CF63] cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>Davom ettirish</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onStartTest(test)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B1870] text-white text-xs font-semibold hover:bg-[#2E1259] cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>Boshlash</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                void onDeleteTest(test);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#BE185D] text-white font-semibold cursor-pointer"
                            >
                              O‘chirish
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#F6F3FC] text-[#5A4C78] cursor-pointer"
                            >
                              Yo‘q
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTestId(test.id);
                                setEditingTitle(test.title);
                              }}
                              aria-label={`Qayta nomlash: ${test.title}`}
                              className="p-2 rounded-lg text-[#736593] hover:bg-[#F6F3FC] hover:text-[#3B1870] cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(test.id)}
                              aria-label={`O‘chirish: ${test.title}`}
                              className="p-2 rounded-lg text-[#736593] hover:bg-[#FDF2F8] hover:text-[#BE185D] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Documents Tab */}
      {tab === 'documents' && (
        <div className="bg-white border border-[#EAE3F7] rounded-2xl divide-y divide-[#F1ECFA] overflow-hidden">
          {filteredDocs.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FileText className="w-8 h-8 text-[#C4B5FD] mx-auto" />
              <p className="text-sm font-semibold text-[#210B42]">Yuklangan hujjatlar yo‘q</p>
            </div>
          ) : (
            filteredDocs.map((doc) => {
              const isConfirming = confirmDeleteId === doc.id;
              return (
                <div
                  key={doc.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#210B42] truncate">{doc.fileName}</p>
                    <p className="text-xs text-[#736593] mt-0.5 tabular-nums">
                      {doc.subject || 'Umumiy fan'} · {doc.fileType.toUpperCase()} · {formatFileSize(doc.fileSize)} · {doc.verifiedCount}/{doc.questionCount} tasdiqlangan · {formatDateUz(doc.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenDocument(doc)}
                      className="px-3.5 py-2 rounded-xl bg-[#F6F3FC] text-[#3B1870] text-xs font-semibold hover:bg-[#EDE8F8] cursor-pointer"
                    >
                      Savollarni ko‘rish
                    </button>
                    {doc.verifiedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onConfigureFromDocument(doc)}
                        className="px-3.5 py-2 rounded-xl bg-[#3B1870] text-white text-xs font-semibold hover:bg-[#2E1259] cursor-pointer"
                      >
                        Yangi test tuzish
                      </button>
                    )}

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            void onDeleteDocument(doc);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#BE185D] text-white font-semibold cursor-pointer"
                        >
                          O‘chirish
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#F6F3FC] text-[#5A4C78] cursor-pointer"
                        >
                          Yo‘q
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(doc.id)}
                        aria-label={`O‘chirish: ${doc.fileName}`}
                        className="p-2 rounded-lg text-[#736593] hover:bg-[#FDF2F8] hover:text-[#BE185D] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* History Tab */}
      {tab === 'history' && (
        <div className="bg-white border border-[#EAE3F7] rounded-2xl divide-y divide-[#F1ECFA] overflow-hidden">
          {attempts.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6B5D8A]">
              Hali test urinishlari tarixi mavjud emas.
            </div>
          ) : (
            attempts.map((a) => (
              <div
                key={a.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#210B42] truncate">{a.testTitle}</p>
                  <p className="text-xs text-[#736593] mt-0.5 tabular-nums">
                    {a.subject} · {a.mode === 'exam' ? 'Imtihon' : 'Mashq'} · {formatDateUz(a.updatedAt)} ·{' '}
                    {a.status === 'completed'
                      ? `${a.correctCount}/${a.totalQuestions} (${a.scorePercent}%)`
                      : 'Tugallanmagan'}
                  </p>
                </div>

                {a.status === 'completed' ? (
                  <button
                    type="button"
                    onClick={() => onViewAttemptResult(a)}
                    className="px-3.5 py-2 rounded-xl bg-[#F6F3FC] text-[#3B1870] text-xs font-semibold hover:bg-[#EDE8F8] whitespace-nowrap cursor-pointer"
                  >
                    Tahlilni ko‘rish
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onResumeAttempt(a)}
                    className="px-3.5 py-2 rounded-xl bg-[#F5C344] text-[#210B42] text-xs font-bold hover:bg-[#F7CF63] whitespace-nowrap cursor-pointer"
                  >
                    Davom ettirish
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
