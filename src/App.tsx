import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, type AuthCredential, type User } from 'firebase/auth';
import { Loader2, MailCheck } from 'lucide-react';
import {
  auth,
  consumeGoogleRedirectResult,
  extractPendingGoogleCredential,
  linkEmailPasswordAccountWithGoogle,
  refreshCurrentUser,
  registerWithEmailPassword,
  signInWithEmailPassword,
  startGoogleAuth,
} from './lib/firebase';
import {
  appendQuestionsToDocument,
  completeAttemptWithTestUpdate,
  createDefaultGuestProfile,
  createGeneratedTest,
  createTestAttempt,
  deleteGeneratedTest,
  deleteStudyDocument,
  incrementAiUsageTransaction,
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
import {
  AuthRequiredForAiError,
  extractDocumentFile,
  extractDocumentTextChunk,
} from './lib/aiApi';
import { extractTextClientSide } from './lib/clientExtract';
import { AppShell } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { AuthPage, type PendingGoogleLink } from './pages/AuthPage';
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
  mapAuthErrorToUzbek,
  selectQuestionIdsForTest,
  splitTextIntoExtractionChunks,
  truncateText,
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
  const [authInitialError, setAuthInitialError] = useState<string | null>(null);
  const [pendingGoogleLink, setPendingGoogleLink] = useState<PendingGoogleLink | null>(null);
  const [emailUnverified, setEmailUnverified] = useState(false);
  const [verificationSentMsg, setVerificationSentMsg] = useState<string | null>(null);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const loadingUidRef = useRef<string | null>(null);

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

  const completeSignedInUser = useCallback(
    async (user: User, navigateToDashboard = true) => {
      if (!user.emailVerified) {
        // Do NOT write to Firestore before email_verified === true (firestore.rules rejects it).
        setProfile(null);
        setEmailUnverified(true);
        setPendingGoogleLink(null);
        setAuthInitialError(null);
        return;
      }
      if (loadingUidRef.current === user.uid) return;
      loadingUidRef.current = user.uid;
      try {
        const loadedProfile = await loadOrCreateUserProfile(
          user.uid,
          user.email || '',
          user.displayName || 'Talaba'
        );
        setProfile(loadedProfile);
        setEmailUnverified(false);
        setPendingGoogleLink(null);
        setAuthInitialError(null);
        await loadWorkspaceData(user.uid);
        if (navigateToDashboard) {
          setPage('dashboard');
        } else {
          setPage((prev) => (prev === 'landing' || prev === 'auth' ? 'dashboard' : prev));
        }
      } finally {
        loadingUidRef.current = null;
      }
    },
    [loadWorkspaceData]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shouldAutostart = params.get('autostart') === '1';

    void (async () => {
      try {
        const redirectCred = await consumeGoogleRedirectResult();
        if (redirectCred?.user) {
          await completeSignedInUser(redirectCred.user, true);
        }
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/account-exists-with-different-credential') {
          const { credential, email } = extractPendingGoogleCredential(err);
          if (credential) {
            setPendingGoogleLink({ email, credential });
            setPage('auth');
            return;
          }
        }
        const mapped = mapAuthErrorToUzbek(code || (err instanceof Error ? err.message : String(err)));
        if (mapped.kind !== 'cancelled') {
          setAuthInitialError(mapped.message);
          setPage('auth');
        }
      }
    })();

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          await completeSignedInUser(user, false);
        } catch (err) {
          console.error('Auth bootstrap failed:', err);
          setGlobalError('Profilni yuklashda xatolik yuz berdi.');
        }
      } else if (shouldAutostart) {
        setEmailUnverified(false);
        await enterGuestMode();
      } else {
        setEmailUnverified(false);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, [completeSignedInUser, enterGuestMode]);

  const handleGoogleSignIn = async (): Promise<{ status: 'signed_in' | 'redirecting' }> => {
    try {
      const result = await startGoogleAuth();
      if (result.status === 'redirecting') {
        return { status: 'redirecting' };
      }
      if (result.credential?.user) {
        await completeSignedInUser(result.credential.user);
      }
      return { status: 'signed_in' };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/account-exists-with-different-credential') {
        const { credential, email } = extractPendingGoogleCredential(err);
        if (credential) {
          const wrapped = new Error(code) as Error & {
            code: string;
            pendingLink: PendingGoogleLink;
          };
          wrapped.code = code;
          wrapped.pendingLink = { email, credential };
          throw wrapped;
        }
      }
      throw err;
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    const cred = await signInWithEmailPassword(email, password);
    if (cred.user) {
      await completeSignedInUser(cred.user);
    }
  };

  const handleEmailRegister = async (email: string, password: string, displayName: string) => {
    const cred = await registerWithEmailPassword(email, password, displayName);
    if (cred.user) {
      await completeSignedInUser(cred.user);
      setVerificationSentMsg('Tasdiqlash havolasi elektron pochtangizga yuborildi.');
    }
  };

  const handleLinkAccount = async (
    email: string,
    password: string,
    pendingCredential: AuthCredential
  ) => {
    const cred = await linkEmailPasswordAccountWithGoogle(email, password, pendingCredential);
    if (cred.user) {
      await completeSignedInUser(cred.user);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      setVerificationSentMsg('Tasdiqlash havolasi qayta yuborildi. Pochtangizni tekshiring.');
    } catch {
      setVerificationSentMsg('Hozircha havolani yuborib bo‘lmadi. Birozdan so‘ng urinib ko‘ring.');
    }
  };

  const handleConfirmEmailVerified = async () => {
    setCheckingVerification(true);
    setVerificationSentMsg(null);
    try {
      const verified = await refreshCurrentUser();
      if (verified && auth.currentUser) {
        await completeSignedInUser(auth.currentUser, true);
      } else {
        setVerificationSentMsg(
          'Hali tasdiqlash aniqlanmadi. Elektron pochtangizdagi havolani bosing va qayta tekshiring.'
        );
      }
    } catch {
      setVerificationSentMsg('Holatni tekshirishda xatolik yuz berdi. Qayta urinib ko‘ring.');
    } finally {
      setCheckingVerification(false);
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
    setEmailUnverified(false);
    setVerificationSentMsg(null);
    setPendingGoogleLink(null);
    setAuthInitialError(null);
    setPage('landing');
  };

  const handleIncrementAiUsage = async () => {
    if (!profile) return;
    const next = await incrementAiUsageTransaction(profile);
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
      const kind = detectFileKind(file.name, file.type);

      setProcessingTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status: 'processing', progressLabel: 'Fayl o‘qilmoqda...' } : t
        )
      );

      try {
        let extractedQuestions: Array<{
          number: number;
          text: string;
          options: Array<{ id: string; text: string }>;
          originalAnswerId: string;
          explanation: string;
        }> = [];
        let hasOriginalAnswerKey = false;
        let rawTextExcerpt = '';
        const warnings: string[] = [];
        let fileType = kind;
        let fileName = file.name;
        let fileSize = file.size;

        // Client-side extraction for TXT/DOCX/PPTX removes Vercel 4.5 MB multipart limit and 60K clipping.
        const clientText =
          kind === 'txt' || kind === 'docx' || kind === 'pptx'
            ? await extractTextClientSide(file)
            : null;

        if (clientText && clientText.length >= 20) {
          const chunks = splitTextIntoExtractionChunks(clientText, 14000);
          rawTextExcerpt = truncateText(clientText, 20000);
          for (let c = 0; c < chunks.length; c++) {
            setProcessingTasks((prev) =>
              prev.map((t) =>
                t.id === taskId
                  ? {
                      ...t,
                      progressLabel:
                        chunks.length > 1
                          ? `${c + 1} / ${chunks.length}-qism tahlil qilinmoqda...`
                          : 'Savollar ajratib olinmoqda...',
                    }
                  : t
              )
            );
            const chunkRes = await extractDocumentTextChunk({
              fileName: file.name,
              fileType: kind,
              fileSize: file.size,
              text: chunks[c],
              chunkIndex: c,
              totalChunks: chunks.length,
            });
            hasOriginalAnswerKey = hasOriginalAnswerKey || chunkRes.hasOriginalAnswerKey;
            warnings.push(...(chunkRes.warnings || []));
            extractedQuestions.push(...chunkRes.questions);
          }
          if (extractedQuestions.length === 0) {
            throw new Error(
              'Hujjatdan test savollari topilmadi. Savollar va variantlar aniq yozilganini tekshiring.'
            );
          }
          // Re-index sequentially if any chunk restarted numbering
          extractedQuestions = extractedQuestions.map((q, idx) => ({
            ...q,
            number: idx + 1,
          }));
        } else {
          setProcessingTasks((prev) =>
            prev.map((t) =>
              t.id === taskId
                ? { ...t, progressLabel: 'OCR va savollarni ajratib olish davom etmoqda...' }
                : t
            )
          );
          const result = await extractDocumentFile(file);
          extractedQuestions = result.questions;
          hasOriginalAnswerKey = result.hasOriginalAnswerKey;
          rawTextExcerpt = result.rawTextExcerpt || '';
          warnings.push(...(result.warnings || []));
          fileType = result.fileType || kind;
          fileName = result.fileName || file.name;
          fileSize = result.fileSize || file.size;
        }

        const now = new Date().toISOString();
        const docId = generateId('doc');

        const mappedQuestions: QuestionItem[] = extractedQuestions.map((q) => ({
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
          fileName,
          fileType,
          fileSize,
          subject,
          rawTextExcerpt,
          questionCount: mappedQuestions.length,
          verifiedCount: 0,
          hasOriginalAnswerKey,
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
                  warnings: warnings.length > 0 ? warnings : undefined,
                  progressLabel: undefined,
                }
              : t
          )
        );
      } catch (err) {
        const message =
          err instanceof AuthRequiredForAiError
            ? err.message
            : err instanceof Error
            ? err.message
            : 'Faylni qayta ishlab bo‘lmadi.';
        setProcessingTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'error',
                  message,
                  progressLabel: undefined,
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

    await saveQuestionUpdates(
      profile.userId,
      activeDocument.id,
      nextQuestions,
      {
        verifiedCount,
        verificationMode,
        status,
      },
      activeQuestions
    );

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

    const linkedTest = activeTest || tests.find((t) => t.id === activeAttempt.testId) || null;
    const nextCount = linkedTest ? linkedTest.attemptCount + 1 : 0;
    const testPatch = linkedTest
      ? {
          status: 'completed' as const,
          lastScorePercent: summary.scorePercent,
          attemptCount: nextCount,
        }
      : undefined;

    await completeAttemptWithTestUpdate(activeAttempt, patch, linkedTest, testPatch);

    const finished: TestAttempt = {
      ...activeAttempt,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setActiveAttempt(finished);
    setAttempts((prev) => prev.map((a) => (a.id === finished.id ? finished : a)));

    if (linkedTest && testPatch) {
      const updatedTest: GeneratedTest = {
        ...linkedTest,
        ...testPatch,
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

  if (emailUnverified && auth.currentUser) {
    return (
      <div className="min-h-screen bg-[#FAF9FE] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-[#EAE3F7] rounded-3xl p-7 shadow-sm space-y-5 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#FEF7E0] text-[#B97706] flex items-center justify-center mx-auto">
            <MailCheck className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-extrabold text-[#210B42]">
              Elektron pochtani tasdiqlang
            </h1>
            <p className="text-sm text-[#5A4C78] leading-relaxed">
              <strong className="text-[#210B42]">{auth.currentUser.email}</strong> manziliga
              tasdiqlash havolasi yuborildi. Xavfsizlik uchun bulutga saqlash va AI funksiyalari
              tasdiqlangandan keyin faollashadi.
            </p>
          </div>
          {verificationSentMsg && (
            <p className="text-xs font-medium text-[#7A4F00] bg-[#FEF7E0] border border-[#F5C344]/60 rounded-xl p-3">
              {verificationSentMsg}
            </p>
          )}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void handleConfirmEmailVerified()}
              disabled={checkingVerification}
              className="w-full py-3 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {checkingVerification ? 'Tekshirilmoqda...' : 'Tasdiqladim, davom etish'}
            </button>
            <button
              type="button"
              onClick={() => void handleResendVerification()}
              className="w-full py-2.5 rounded-xl bg-[#F6F3FC] border border-[#D8CEEE] text-[#3B1870] text-xs font-semibold hover:bg-[#EDE8F8] transition-colors cursor-pointer"
            >
              Havolani qayta yuborish
            </button>
            <div className="flex items-center justify-center gap-4 pt-2 text-xs font-semibold text-[#6B5D8A]">
              <button
                type="button"
                onClick={() => void enterGuestMode()}
                className="hover:text-[#3B1870] cursor-pointer"
              >
                Mehmon sifatida ko‘rish
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="hover:text-[#BE185D] cursor-pointer"
              >
                Chiqish
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (page === 'auth' || !profile) {
    return (
      <AuthPage
        onGoogleSignIn={handleGoogleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onLinkAccount={handleLinkAccount}
        onContinueAsGuest={() => void enterGuestMode()}
        onBack={() => setPage('landing')}
        initialPendingLink={pendingGoogleLink}
        initialError={authInitialError}
        onClearInitialAuthState={() => {
          setPendingGoogleLink(null);
          setAuthInitialError(null);
        }}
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

      {!isGuest && emailUnverified && (
        <div className="mb-6 p-4 rounded-xl bg-[#FEF7E0] border border-[#F5C344]/60 text-sm text-[#7A4F00] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <MailCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#B97706]" />
            <span>
              Elektron pochtangiz hali tasdiqlanmagan. Bulutga ma’lumot saqlash uchun pochtangizdagi
              tasdiqlash havolasini bosing.
              {verificationSentMsg ? ` ${verificationSentMsg}` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleResendVerification()}
            className="shrink-0 px-3.5 py-2 rounded-lg bg-white border border-[#F5C344] text-xs font-semibold text-[#7A4F00] hover:bg-[#FFF9E8] transition-colors cursor-pointer"
          >
            Havolani qayta yuborish
          </button>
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
        <UploadPage
          isGuest={isGuest}
          onRequestSignIn={() => setPage('auth')}
          onStartProcessing={(files, subj) => void handleStartProcessing(files, subj)}
        />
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
          onRequestSignIn={() => setPage('auth')}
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
