import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { auth, googleProvider, testFirestoreConnection } from './lib/firebase';
import {
  appendQuestionsToDocument,
  createDefaultGuestProfile,
  createGeneratedTest,
  createTestAttempt,
  deleteGeneratedTest,
  deleteStudyDocument,
  isGuestOwner,
  loadDocumentQuestions,
  loadOrCreateUserProfile,
  loadUserAttempts,
  loadUserDocuments,
  loadUserTests,
  saveDocumentWithQuestions,
  saveQuestionUpdates,
  updateGeneratedTest,
  updateTestAttempt,
  updateUserProfileData,
} from './lib/dataService';
import { extractDocumentFile } from './lib/aiApi';
import { AppShell } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { UploadPage } from './pages/UploadPage';
import { ProcessingPage, type ProcessingTaskItem } from './pages/ProcessingPage';
import { VerifyAnswersPage } from './pages/VerifyAnswersPage';
import { ConfigureTestPage, type TestConfigDraft } from './pages/ConfigureTestPage';
import { InteractiveTestPage } from './pages/InteractiveTestPage';
import { ResultsPage } from './pages/ResultsPage';
import { LibraryPage } from './pages/LibraryPage';
import { ProfilePage } from './pages/ProfilePage';
import type {
  AppPage,
  GeneratedTest,
  QuestionItem,
  StudyDocument,
  SupportedLanguage,
  TestAttempt,
  UserProfile,
  VerificationMode,
} from './types/models';
import {
  calculateTestScore,
  countVerifiedQuestions,
  detectFileKind,
  generateId,
  selectQuestionIdsForTest,
} from './utils/quizLogic';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [page, setPage] = useState<AppPage>('landing');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [tests, setTests] = useState<GeneratedTest[]>([]);
  const [attempts, setAttempts] = useState<TestAttempt[]>([]);

  const [processingTasks, setProcessingTasks] = useState<ProcessingTaskItem[]>([]);
  const [activeDocument, setActiveDocument] = useState<StudyDocument | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<QuestionItem[]>([]);
  const [activeAttempt, setActiveAttempt] = useState<TestAttempt | null>(null);
  const [activeTest, setActiveTest] = useState<GeneratedTest | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const isGuest = profile ? isGuestOwner(profile.userId) : false;

  const loadWorkspaceData = useCallback(async (uid: string) => {
    setDataLoading(true);
    setGlobalError(null);
    try {
      const [docs, tList, aList] = await Promise.all([
        loadUserDocuments(uid),
        loadUserTests(uid),
        loadUserAttempts(uid),
      ]);
      setDocuments(docs);
      setTests(tList);
      setAttempts(aList);
    } catch (err) {
      console.error('Workspace load error:', err);
      setGlobalError('Ma’lumotlarni yuklashda xatolik yuz berdi. Sahifani yangilab ko‘ring.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  const enterGuestMode = useCallback(async () => {
    const guestProfile = await loadOrCreateUserProfile('guest_local', 'mehmon@sessiyauz.local', 'Sinov talabasi');
    setProfile(guestProfile || createDefaultGuestProfile());
    await loadWorkspaceData('guest_local');
    setPage('dashboard');
  }, [loadWorkspaceData]);

  useEffect(() => {
    void testFirestoreConnection();

    const params = new URLSearchParams(window.location.search);
    const shouldAutostart = params.get('autostart') === '1';

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          const loadedProfile = await loadOrCreateUserProfile(
            user.uid,
            user.email || '',
            user.displayName || 'Talaba'
          );
          setProfile(loadedProfile);
          await loadWorkspaceData(user.uid);
          setPage((prev) => (prev === 'landing' || prev === 'auth' ? 'dashboard' : prev));
        } catch (err) {
          console.error('Auth bootstrap failed:', err);
          setGlobalError('Profilni yuklashda xatolik yuz berdi.');
        }
      } else if (shouldAutostart) {
        await enterGuestMode();
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, [enterGuestMode, loadWorkspaceData]);

  const handleGoogleSignIn = async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    if (cred.user) {
      const loadedProfile = await loadOrCreateUserProfile(
        cred.user.uid,
        cred.user.email || '',
        cred.user.displayName || 'Talaba'
      );
      setProfile(loadedProfile);
      await loadWorkspaceData(cred.user.uid);
      setPage('dashboard');
    }
  };

  const handleLogout = async () => {
    if (!isGuest) {
      await signOut(auth);
    }
    setProfile(null);
    setDocuments([]);
    setTests([]);
    setAttempts([]);
    setActiveDocument(null);
    setActiveQuestions([]);
    setActiveAttempt(null);
    setActiveTest(null);
    setPage('landing');
  };

  const handleIncrementAiUsage = async () => {
    if (!profile) return;
    const next = await updateUserProfileData(profile, {
      aiUsedThisMonth: profile.aiUsedThisMonth + 1,
    });
    setProfile(next);
  };

  const handleStartProcessing = async (files: File[], subject: string) => {
    if (!profile) return;

    const initialTasks: ProcessingTaskItem[] = files.map((file, idx) => ({
      id: `task_${Date.now()}_${idx}`,
      fileName: file.name,
      fileSize: file.size,
      status: 'queued',
    }));

    setProcessingTasks(initialTasks);
    setPage('processing');

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const taskId = initialTasks[i].id;

      setProcessingTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: 'processing' } : t))
      );

      try {
        const result = await extractDocumentFile(file);
        const now = new Date().toISOString();
        const docId = generateId('doc');

        const mappedQuestions: QuestionItem[] = result.questions.map((q) => ({
          id: generateId('q'),
          ownerId: profile.userId,
          docId,
          number: q.number,
          text: q.text,
          options: q.options,
          source: 'document',
          difficulty: 'unspecified',
          originalAnswerId: q.originalAnswerId,
          aiSuggestedAnswerId: '',
          aiConfidence: 'none',
          aiExplanation: '',
          finalAnswerId: '',
          verificationStatus: 'pending',
          explanation: q.explanation,
          createdAt: now,
          updatedAt: now,
        }));

        const docItem: StudyDocument = {
          id: docId,
          ownerId: profile.userId,
          fileName: result.fileName,
          fileType: result.fileType || detectFileKind(file.name, file.type),
          fileSize: result.fileSize || file.size,
          subject,
          rawTextExcerpt: result.rawTextExcerpt || '',
          questionCount: mappedQuestions.length,
          verifiedCount: 0,
          hasOriginalAnswerKey: result.hasOriginalAnswerKey,
          verificationMode: 'unset',
          status: 'extracted',
          createdAt: now,
          updatedAt: now,
        };

        await saveDocumentWithQuestions(docItem, mappedQuestions);
        await handleIncrementAiUsage();

        setDocuments((prev) => [docItem, ...prev]);
        setProcessingTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'done',
                  document: docItem,
                  warnings: result.warnings,
                }
              : t
          )
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Faylni qayta ishlab bo‘lmadi.';
        setProcessingTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'error',
                  message,
                }
              : t
          )
        );
      }
    }
  };

  const handleOpenDocument = async (docItem: StudyDocument, targetPage: 'verify' | 'configure' = 'verify') => {
    if (!profile) return;
    setDataLoading(true);
    setGlobalError(null);
    try {
      const qs = await loadDocumentQuestions(profile.userId, docItem.id);
      setActiveDocument(docItem);
      setActiveQuestions(qs);
      setPage(targetPage);
    } catch (err) {
      console.error(err);
      setGlobalError('Savollarni yuklashda xatolik yuz berdi.');
    } finally {
      setDataLoading(false);
    }
  };

  const handleSaveQuestions = async (
    nextQuestions: QuestionItem[],
    verificationMode: VerificationMode
  ) => {
    if (!profile || !activeDocument) return;
    const verifiedCount = countVerifiedQuestions(nextQuestions);
    const status = verifiedCount >= nextQuestions.length && nextQuestions.length > 0 ? 'verified' : 'verifying';

    await saveQuestionUpdates(profile.userId, activeDocument.id, nextQuestions, {
      verifiedCount,
      verificationMode,
      status,
    });

    const updatedDoc: StudyDocument = {
      ...activeDocument,
      verifiedCount,
      verificationMode,
      status,
      updatedAt: new Date().toISOString(),
    };
    setActiveDocument(updatedDoc);
    setActiveQuestions(nextQuestions);
    setDocuments((prev) => prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)));
  };

  const handleAppendQuestions = async (newQuestions: QuestionItem[]) => {
    if (!activeDocument) return;
    const combined = [...activeQuestions, ...newQuestions];
    const verifiedCount = countVerifiedQuestions(combined);
    await appendQuestionsToDocument(activeDocument, newQuestions, verifiedCount, combined.length);

    const updatedDoc: StudyDocument = {
      ...activeDocument,
      questionCount: combined.length,
      verifiedCount,
      updatedAt: new Date().toISOString(),
    };
    setActiveDocument(updatedDoc);
    setActiveQuestions(combined);
    setDocuments((prev) => prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)));
  };

  const launchAttemptForTest = async (
    testItem: GeneratedTest,
    qs: QuestionItem[],
    customQuestionIds?: string[]
  ) => {
    if (!profile) return;
    const seed = Math.floor(Math.random() * 1000000) + 1;
    const chosenIds =
      customQuestionIds && customQuestionIds.length > 0
        ? customQuestionIds
        : selectQuestionIdsForTest(qs, testItem.questionCount, testItem.randomizeQuestions, seed, true);

    if (chosenIds.length === 0) {
      setGlobalError('Ushbu test uchun tasdiqlangan savollar topilmadi. Avval javoblarni belgilang.');
      return;
    }

    const now = new Date().toISOString();
    const limitSeconds = Math.max(0, testItem.timeLimitMinutes * 60);

    const attempt: TestAttempt = {
      id: generateId('att'),
      ownerId: profile.userId,
      testId: testItem.id,
      docId: testItem.docId,
      testTitle: testItem.title,
      subject: testItem.subject,
      mode: testItem.mode,
      questionIds: chosenIds,
      answers: {},
      optionOrderSeed: seed,
      randomizeOptions: testItem.randomizeOptions,
      currentIndex: 0,
      timeLimitSeconds: limitSeconds,
      remainingSeconds: limitSeconds,
      timeSpentSeconds: 0,
      totalQuestions: chosenIds.length,
      correctCount: 0,
      incorrectCount: 0,
      unansweredCount: chosenIds.length,
      scorePercent: 0,
      status: 'in_progress',
      createdAt: now,
      updatedAt: now,
    };

    await createTestAttempt(attempt);
    await updateGeneratedTest(testItem, { status: 'in_progress' });

    setAttempts((prev) => [attempt, ...prev]);
    setTests((prev) => prev.map((t) => (t.id === testItem.id ? { ...t, status: 'in_progress' } : t)));
    setActiveTest(testItem);
    setActiveQuestions(qs);
    setActiveAttempt(attempt);
    setPage('test');
  };

  const handleCreateAndStartTest = async (config: TestConfigDraft) => {
    if (!profile || !activeDocument) return;
    const now = new Date().toISOString();
    const testItem: GeneratedTest = {
      id: generateId('tst'),
      ownerId: profile.userId,
      docId: activeDocument.id,
      title: config.title,
      subject: config.subject,
      questionCount: config.questionCount,
      timeLimitMinutes: config.timeLimitMinutes,
      randomizeQuestions: config.randomizeQuestions,
      randomizeOptions: config.randomizeOptions,
      mode: config.mode,
      status: 'ready',
      lastScorePercent: 0,
      attemptCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await createGeneratedTest(testItem);
    setTests((prev) => [testItem, ...prev]);
    await launchAttemptForTest(testItem, activeQuestions);
  };

  const handleStartExistingTest = async (testItem: GeneratedTest) => {
    if (!profile) return;
    setDataLoading(true);
    try {
      const qs = await loadDocumentQuestions(profile.userId, testItem.docId);
      await launchAttemptForTest(testItem, qs);
    } catch (err) {
      console.error(err);
      setGlobalError('Test savollarini yuklashda xatolik yuz berdi.');
    } finally {
      setDataLoading(false);
    }
  };

  const handleResumeAttempt = async (attempt: TestAttempt) => {
    if (!profile) return;
    setDataLoading(true);
    try {
      const qs = await loadDocumentQuestions(profile.userId, attempt.docId);
      const linkedTest = tests.find((t) => t.id === attempt.testId) || null;
      setActiveTest(linkedTest);
      setActiveQuestions(qs);
      setActiveAttempt(attempt);
      setPage('test');
    } catch (err) {
      console.error(err);
      setGlobalError('Testni davom ettirib bo‘lmadi.');
    } finally {
      setDataLoading(false);
    }
  };

  const handleViewAttemptResult = async (attempt: TestAttempt) => {
    if (!profile) return;
    setDataLoading(true);
    try {
      const qs = await loadDocumentQuestions(profile.userId, attempt.docId);
      const linkedTest = tests.find((t) => t.id === attempt.testId) || null;
      setActiveTest(linkedTest);
      setActiveQuestions(qs);
      setActiveAttempt(attempt);
      setPage('results');
    } catch (err) {
      console.error(err);
      setGlobalError('Natija tafsilotlarini yuklab bo‘lmadi.');
    } finally {
      setDataLoading(false);
    }
  };

  const handleSaveAttemptProgress = async (patch: {
    answers: Record<string, string>;
    currentIndex: number;
    remainingSeconds: number;
    timeSpentSeconds: number;
  }) => {
    if (!activeAttempt || activeAttempt.status === 'completed') return;
    await updateTestAttempt(activeAttempt, patch);
    setActiveAttempt((prev) => (prev ? { ...prev, ...patch } : prev));
    setAttempts((prev) =>
      prev.map((a) => (a.id === activeAttempt.id ? { ...a, ...patch } : a))
    );
  };

  const handleFinishAttempt = async (finalState: {
    answers: Record<string, string>;
    timeSpentSeconds: number;
    remainingSeconds: number;
  }) => {
    if (!activeAttempt) return;
    const qMap = new Map(activeQuestions.map((q) => [q.id, q]));
    const summary = calculateTestScore(activeAttempt.questionIds, finalState.answers, qMap);

    const patch = {
      answers: finalState.answers,
      timeSpentSeconds: finalState.timeSpentSeconds,
      remainingSeconds: finalState.remainingSeconds,
      correctCount: summary.correctCount,
      incorrectCount: summary.incorrectCount,
      unansweredCount: summary.unansweredCount,
      scorePercent: summary.scorePercent,
      status: 'completed' as const,
    };

    await updateTestAttempt(activeAttempt, patch);
    const finished: TestAttempt = {
      ...activeAttempt,
      ...patch,
      updatedAt: new Date().toISOString(),
    };

    setActiveAttempt(finished);
    setAttempts((prev) => prev.map((a) => (a.id === finished.id ? finished : a)));

    const linkedTest = activeTest || tests.find((t) => t.id === activeAttempt.testId);
    if (linkedTest) {
      const nextCount = linkedTest.attemptCount + 1;
      await updateGeneratedTest(linkedTest, {
        status: 'completed',
        lastScorePercent: summary.scorePercent,
        attemptCount: nextCount,
      });
      const updatedTest: GeneratedTest = {
        ...linkedTest,
        status: 'completed',
        lastScorePercent: summary.scorePercent,
        attemptCount: nextCount,
        updatedAt: new Date().toISOString(),
      };
      setActiveTest(updatedTest);
      setTests((prev) => prev.map((t) => (t.id === updatedTest.id ? updatedTest : t)));
    }

    setPage('results');
  };

  const handleDeleteDocument = async (docItem: StudyDocument) => {
    if (!profile) return;
    await deleteStudyDocument(profile.userId, docItem.id);
    setDocuments((prev) => prev.filter((d) => d.id !== docItem.id));
    setTests((prev) => prev.filter((t) => t.docId !== docItem.id));
    setAttempts((prev) => prev.filter((a) => a.docId !== docItem.id));
  };

  const handleRenameTest = async (testItem: GeneratedTest, newTitle: string) => {
    await updateGeneratedTest(testItem, { title: newTitle });
    setTests((prev) => prev.map((t) => (t.id === testItem.id ? { ...t, title: newTitle } : t)));
  };

  const handleDeleteTest = async (testItem: GeneratedTest) => {
    if (!profile) return;
    await deleteGeneratedTest(profile.userId, testItem.id);
    setTests((prev) => prev.filter((t) => t.id !== testItem.id));
    setAttempts((prev) => prev.filter((a) => a.testId !== testItem.id));
  };

  const handleSaveProfile = async (patch: {
    displayName: string;
    university: string;
    faculty: string;
    course: string;
    language: SupportedLanguage;
  }) => {
    if (!profile) return;
    const updated = await updateUserProfileData(profile, patch);
    setProfile(updated);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF9FE] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#4A1F91]" />
        <p className="text-sm font-medium text-[#5A4C78]">Sessiya Uz yuklanmoqda...</p>
      </div>
    );
  }

  if (page === 'landing') {
    return (
      <LandingPage
        onGetStarted={() => setPage('auth')}
        onTryGuest={() => void enterGuestMode()}
      />
    );
  }

  if (page === 'auth' || !profile) {
    return (
      <AuthPage
        onGoogleSignIn={handleGoogleSignIn}
        onContinueAsGuest={() => void enterGuestMode()}
        onBack={() => setPage('landing')}
      />
    );
  }

  return (
    <AppShell
      currentPage={page}
      profile={profile}
      isGuest={isGuest}
      onNavigate={(p) => {
        setGlobalError(null);
        setPage(p);
      }}
      onLogout={() => void handleLogout()}
    >
      {globalError && (
        <div
          role="alert"
          className="mb-6 p-4 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-sm text-[#9D174D]"
        >
          {globalError}
        </div>
      )}

      {dataLoading && (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#5A4C78]">
          <Loader2 className="w-5 h-5 animate-spin text-[#4A1F91]" />
          <span>Yuklanmoqda...</span>
        </div>
      )}

      {!dataLoading && page === 'dashboard' && (
        <DashboardPage
          profile={profile}
          documents={documents}
          tests={tests}
          attempts={attempts}
          onNavigate={setPage}
          onOpenDocument={(doc) =>
            void handleOpenDocument(
              doc,
              doc.verifiedCount > 0 && doc.verifiedCount >= doc.questionCount ? 'configure' : 'verify'
            )
          }
          onResumeAttempt={(att) => void handleResumeAttempt(att)}
          onStartTest={(t) => void handleStartExistingTest(t)}
        />
      )}

      {!dataLoading && page === 'upload' && (
        <UploadPage onStartProcessing={(files, subj) => void handleStartProcessing(files, subj)} />
      )}

      {!dataLoading && page === 'processing' && (
        <ProcessingPage
          tasks={processingTasks}
          onOpenDocument={(doc) => void handleOpenDocument(doc, 'verify')}
          onRetryUpload={() => setPage('upload')}
          onGoLibrary={() => setPage('library')}
        />
      )}

      {!dataLoading && page === 'verify' && activeDocument && (
        <VerifyAnswersPage
          document={activeDocument}
          questions={activeQuestions}
          onSaveQuestions={handleSaveQuestions}
          onAppendQuestions={handleAppendQuestions}
          onProceedToConfigure={() => setPage('configure')}
          onIncrementAiUsage={handleIncrementAiUsage}
        />
      )}

      {!dataLoading && page === 'configure' && activeDocument && (
        <ConfigureTestPage
          document={activeDocument}
          questions={activeQuestions}
          onBackToVerify={() => setPage('verify')}
          onCreateAndStart={handleCreateAndStartTest}
        />
      )}

      {!dataLoading && page === 'test' && activeAttempt && (
        <InteractiveTestPage
          attempt={activeAttempt}
          questions={activeQuestions}
          onSaveProgress={handleSaveAttemptProgress}
          onFinishAttempt={handleFinishAttempt}
          onExit={() => setPage('library')}
        />
      )}

      {!dataLoading && page === 'results' && activeAttempt && (
        <ResultsPage
          attempt={activeAttempt}
          allAttemptsForTest={attempts.filter((a) => a.testId === activeAttempt.testId)}
          questions={activeQuestions}
          onRetryEntire={() => {
            const linked = activeTest || tests.find((t) => t.id === activeAttempt.testId);
            if (linked) {
              void launchAttemptForTest(linked, activeQuestions);
            }
          }}
          onRetryWrongOnly={(wrongIds) => {
            const linked = activeTest || tests.find((t) => t.id === activeAttempt.testId);
            if (linked) {
              void launchAttemptForTest(linked, activeQuestions, wrongIds);
            }
          }}
          onOpenAttempt={(a) => setActiveAttempt(a)}
          onBackToLibrary={() => setPage('library')}
        />
      )}

      {!dataLoading && page === 'library' && (
        <LibraryPage
          documents={documents}
          tests={tests}
          attempts={attempts}
          onUploadNew={() => setPage('upload')}
          onOpenDocument={(doc) => void handleOpenDocument(doc, 'verify')}
          onConfigureFromDocument={(doc) => void handleOpenDocument(doc, 'configure')}
          onDeleteDocument={handleDeleteDocument}
          onStartTest={(t) => void handleStartExistingTest(t)}
          onRenameTest={handleRenameTest}
          onDeleteTest={handleDeleteTest}
          onResumeAttempt={(a) => void handleResumeAttempt(a)}
          onViewAttemptResult={(a) => void handleViewAttemptResult(a)}
        />
      )}

      {!dataLoading && page === 'profile' && (
        <ProfilePage
          profile={profile}
          isGuest={isGuest}
          onSaveProfile={handleSaveProfile}
        />
      )}
    </AppShell>
  );
}
