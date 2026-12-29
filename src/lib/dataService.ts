import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  GeneratedTest,
  QuestionItem,
  StudyDocument,
  TestAttempt,
  UserProfile,
} from '../types/models';
import { diffChangedQuestions, sanitizeId, truncateText } from '../utils/quizLogic';

const GUEST_STORAGE_KEY = 'sessiya_uz_guest_store_v1';

interface GuestStore {
  profile: UserProfile | null;
  documents: StudyDocument[];
  questionsByDoc: Record<string, QuestionItem[]>;
  tests: GeneratedTest[];
  attempts: TestAttempt[];
}

function readGuestStore(): GuestStore {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) {
      return { profile: null, documents: [], questionsByDoc: {}, tests: [], attempts: [] };
    }
    const parsed = JSON.parse(raw) as Partial<GuestStore>;
    return {
      profile: parsed.profile ?? null,
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      questionsByDoc: parsed.questionsByDoc ?? {},
      tests: Array.isArray(parsed.tests) ? parsed.tests : [],
      attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
    };
  } catch {
    return { profile: null, documents: [], questionsByDoc: {}, tests: [], attempts: [] };
  }
}

function writeGuestStore(store: GuestStore): void {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(store));
  } catch (err) {
    console.error('Local preview save failed:', err);
    throw new Error(
      'Brauzer xotirasi to‘ldi. Eski hujjat yoki testlarni o‘chirib, qayta urinib ko‘ring.'
    );
  }
}

function timestampToIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function normalizeDocData<T extends { createdAt: string; updatedAt: string }>(data: Record<string, unknown>): T {
  return {
    ...data,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  } as T;
}

export function isGuestOwner(uid: string): boolean {
  return uid === 'guest_local';
}

export function createDefaultGuestProfile(): UserProfile {
  const now = new Date().toISOString();
  const profile: UserProfile = {
    userId: 'guest_local',
    displayName: 'Sinov talabasi',
    email: 'mehmon@sessiyauz.local',
    university: 'Toshkent axborot texnologiyalari universiteti',
    faculty: 'Dasturiy injiniring',
    course: '2-kurs',
    language: 'uz',
    plan: 'free',
    aiUsedThisMonth: 0,
    aiMonthlyLimit: 50,
    createdAt: now,
    updatedAt: now,
  };
  const store = readGuestStore();
  store.profile = profile;
  writeGuestStore(store);
  return profile;
}

// ---------- Profile ----------
export async function loadOrCreateUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  if (isGuestOwner(uid)) {
    const store = readGuestStore();
    return store.profile ?? createDefaultGuestProfile();
  }

  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return normalizeDocData<UserProfile>(snap.data());
    }
    const cleanName = truncateText(displayName.trim() || 'Talaba', 120);
    const cleanEmail = truncateText(email.trim(), 200);
    await setDoc(ref, {
      userId: uid,
      displayName: cleanName,
      email: cleanEmail,
      university: '',
      faculty: '',
      course: '',
      language: 'uz',
      plan: 'free',
      aiUsedThisMonth: 0,
      aiMonthlyLimit: 50,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const created = await getDoc(ref);
    return normalizeDocData<UserProfile>(created.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileData(
  profile: UserProfile,
  patch: Partial<Pick<UserProfile, 'displayName' | 'university' | 'faculty' | 'course' | 'language' | 'aiUsedThisMonth'>>
): Promise<UserProfile> {
  const now = new Date().toISOString();
  const next: UserProfile = {
    ...profile,
    displayName: truncateText((patch.displayName ?? profile.displayName).trim() || 'Talaba', 120),
    university: truncateText((patch.university ?? profile.university).trim(), 160),
    faculty: truncateText((patch.faculty ?? profile.faculty).trim(), 160),
    course: truncateText((patch.course ?? profile.course).trim(), 32),
    language: patch.language ?? profile.language,
    aiUsedThisMonth: patch.aiUsedThisMonth ?? profile.aiUsedThisMonth,
    updatedAt: now,
  };

  if (isGuestOwner(profile.userId)) {
    const store = readGuestStore();
    store.profile = next;
    writeGuestStore(store);
    return next;
  }

  const path = `users/${profile.userId}`;
  try {
    await updateDoc(doc(db, 'users', profile.userId), {
      displayName: next.displayName,
      university: next.university,
      faculty: next.faculty,
      course: next.course,
      language: next.language,
      aiUsedThisMonth: next.aiUsedThisMonth,
      updatedAt: serverTimestamp(),
    });
    return next;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Atomically checks and increments the monthly AI usage counter using a Firestore transaction.
 * Note: Because this runs from the client under Starter Tier (no IAM service account),
 * it prevents accidental race conditions and enforces rules (+1 up to aiMonthlyLimit),
 * but is NOT tamper-proof against a determined verified user bypassing the UI.
 */
export async function incrementAiUsageTransaction(profile: UserProfile): Promise<UserProfile> {
  if (isGuestOwner(profile.userId)) {
    const store = readGuestStore();
    const base = store.profile ?? profile;
    const nextCount = base.aiUsedThisMonth + 1;
    if (nextCount > base.aiMonthlyLimit) {
      throw new Error(
        `Oylik AI limiti (${base.aiMonthlyLimit}) tugagan. Qo‘lda rejimda cheklovsiz davom etishingiz mumkin.`
      );
    }
    const updated: UserProfile = {
      ...base,
      aiUsedThisMonth: nextCount,
      updatedAt: new Date().toISOString(),
    };
    store.profile = updated;
    writeGuestStore(store);
    return updated;
  }

  const path = `users/${profile.userId}`;
  const ref = doc(db, 'users', profile.userId);
  try {
    const nextUsed = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('Foydalanuvchi profili topilmadi.');
      }
      const data = snap.data();
      const currentUsed = Number(data.aiUsedThisMonth ?? 0);
      const monthlyLimit = Number(data.aiMonthlyLimit ?? 50);
      if (currentUsed >= monthlyLimit) {
        throw new Error(
          `Oylik AI limiti (${monthlyLimit}) tugagan. Qo‘lda rejimda cheklovsiz davom etishingiz mumkin.`
        );
      }
      const incremented = currentUsed + 1;
      tx.update(ref, {
        aiUsedThisMonth: incremented,
        updatedAt: serverTimestamp(),
      });
      return incremented;
    });
    return {
      ...profile,
      aiUsedThisMonth: nextUsed,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Oylik AI limiti')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Documents & Questions ----------
export async function loadUserDocuments(uid: string): Promise<StudyDocument[]> {
  if (isGuestOwner(uid)) {
    return [...readGuestStore().documents].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  const path = 'documents';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => normalizeDocData<StudyDocument>(d.data()))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadDocumentQuestions(uid: string, docId: string): Promise<QuestionItem[]> {
  if (isGuestOwner(uid)) {
    return [...(readGuestStore().questionsByDoc[docId] || [])].sort((a, b) => a.number - b.number);
  }
  const path = `documents/${docId}/questions`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => normalizeDocData<QuestionItem>(d.data()))
      .sort((a, b) => a.number - b.number);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveDocumentWithQuestions(
  docItem: StudyDocument,
  questions: QuestionItem[]
): Promise<void> {
  const safeDoc: StudyDocument = {
    ...docItem,
    id: sanitizeId(docItem.id),
    fileName: truncateText(docItem.fileName, 240),
    subject: truncateText(docItem.subject, 120),
    rawTextExcerpt: truncateText(docItem.rawTextExcerpt, 20000),
  };

  if (isGuestOwner(safeDoc.ownerId)) {
    const store = readGuestStore();
    store.documents = [safeDoc, ...store.documents.filter((d) => d.id !== safeDoc.id)];
    store.questionsByDoc[safeDoc.id] = questions;
    writeGuestStore(store);
    return;
  }

  const docPath = `documents/${safeDoc.id}`;
  try {
    await setDoc(doc(db, 'documents', safeDoc.id), {
      id: safeDoc.id,
      ownerId: safeDoc.ownerId,
      fileName: safeDoc.fileName,
      fileType: safeDoc.fileType,
      fileSize: Math.min(safeDoc.fileSize, 52428800),
      subject: safeDoc.subject,
      rawTextExcerpt: safeDoc.rawTextExcerpt,
      questionCount: questions.length,
      verifiedCount: safeDoc.verifiedCount,
      hasOriginalAnswerKey: safeDoc.hasOriginalAnswerKey,
      verificationMode: safeDoc.verificationMode,
      status: safeDoc.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Save questions in batches (max 400 per batch)
    for (let i = 0; i < questions.length; i += 200) {
      const batch = writeBatch(db);
      const slice = questions.slice(i, i + 200);
      for (const qItem of slice) {
        const qId = sanitizeId(qItem.id);
        const qRef = doc(db, 'documents', safeDoc.id, 'questions', qId);
        batch.set(qRef, {
          id: qId,
          ownerId: safeDoc.ownerId,
          docId: safeDoc.id,
          number: qItem.number,
          text: truncateText(qItem.text, 4000),
          options: qItem.options.slice(0, 6).map((o) => ({
            id: truncateText(o.id, 16),
            text: truncateText(o.text, 1000),
          })),
          source: qItem.source,
          difficulty: qItem.difficulty,
          originalAnswerId: truncateText(qItem.originalAnswerId, 16),
          aiSuggestedAnswerId: truncateText(qItem.aiSuggestedAnswerId, 16),
          aiConfidence: qItem.aiConfidence,
          aiExplanation: truncateText(qItem.aiExplanation, 2000),
          finalAnswerId: truncateText(qItem.finalAnswerId, 16),
          verificationStatus: qItem.verificationStatus,
          explanation: truncateText(qItem.explanation, 2000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function appendQuestionsToDocument(
  docItem: StudyDocument,
  newQuestions: QuestionItem[],
  totalVerifiedCount: number,
  totalQuestionCount: number
): Promise<void> {
  if (isGuestOwner(docItem.ownerId)) {
    const store = readGuestStore();
    const existing = store.questionsByDoc[docItem.id] || [];
    store.questionsByDoc[docItem.id] = [...existing, ...newQuestions];
    store.documents = store.documents.map((d) =>
      d.id === docItem.id
        ? {
            ...d,
            questionCount: totalQuestionCount,
            verifiedCount: totalVerifiedCount,
            updatedAt: new Date().toISOString(),
          }
        : d
    );
    writeGuestStore(store);
    return;
  }

  const path = `documents/${docItem.id}/questions`;
  try {
    const batch = writeBatch(db);
    for (const qItem of newQuestions) {
      const qId = sanitizeId(qItem.id);
      batch.set(doc(db, 'documents', docItem.id, 'questions', qId), {
        id: qId,
        ownerId: docItem.ownerId,
        docId: docItem.id,
        number: qItem.number,
        text: truncateText(qItem.text, 4000),
        options: qItem.options.slice(0, 6).map((o) => ({
          id: truncateText(o.id, 16),
          text: truncateText(o.text, 1000),
        })),
        source: qItem.source,
        difficulty: qItem.difficulty,
        originalAnswerId: truncateText(qItem.originalAnswerId, 16),
        aiSuggestedAnswerId: truncateText(qItem.aiSuggestedAnswerId, 16),
        aiConfidence: qItem.aiConfidence,
        aiExplanation: truncateText(qItem.aiExplanation, 2000),
        finalAnswerId: truncateText(qItem.finalAnswerId, 16),
        verificationStatus: qItem.verificationStatus,
        explanation: truncateText(qItem.explanation, 2000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'documents', docItem.id), {
      questionCount: totalQuestionCount,
      verifiedCount: totalVerifiedCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateDocumentMeta(
  docItem: StudyDocument,
  patch: Partial<
    Pick<
      StudyDocument,
      'fileName' | 'subject' | 'questionCount' | 'verifiedCount' | 'verificationMode' | 'status' | 'hasOriginalAnswerKey'
    >
  >
): Promise<void> {
  if (isGuestOwner(docItem.ownerId)) {
    const store = readGuestStore();
    store.documents = store.documents.map((d) =>
      d.id === docItem.id ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d
    );
    writeGuestStore(store);
    return;
  }

  const path = `documents/${docItem.id}`;
  try {
    await updateDoc(doc(db, 'documents', docItem.id), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveQuestionUpdates(
  uid: string,
  docId: string,
  updatedQuestions: QuestionItem[],
  docMetaPatch: Partial<Pick<StudyDocument, 'verifiedCount' | 'verificationMode' | 'status'>>,
  previousQuestions?: readonly QuestionItem[]
): Promise<void> {
  if (isGuestOwner(uid)) {
    const store = readGuestStore();
    store.questionsByDoc[docId] = updatedQuestions;
    store.documents = store.documents.map((d) =>
      d.id === docId ? { ...d, ...docMetaPatch, updatedAt: new Date().toISOString() } : d
    );
    writeGuestStore(store);
    return;
  }

  const changed = previousQuestions
    ? diffChangedQuestions(previousQuestions, updatedQuestions)
    : updatedQuestions;

  const path = `documents/${docId}/questions`;
  try {
    for (let i = 0; i < changed.length; i += 200) {
      const batch = writeBatch(db);
      for (const qItem of changed.slice(i, i + 200)) {
        batch.update(doc(db, 'documents', docId, 'questions', qItem.id), {
          text: truncateText(qItem.text, 4000),
          options: qItem.options.slice(0, 6).map((o) => ({
            id: truncateText(o.id, 16),
            text: truncateText(o.text, 1000),
          })),
          difficulty: qItem.difficulty,
          aiSuggestedAnswerId: truncateText(qItem.aiSuggestedAnswerId, 16),
          aiConfidence: qItem.aiConfidence,
          aiExplanation: truncateText(qItem.aiExplanation, 2000),
          finalAnswerId: truncateText(qItem.finalAnswerId, 16),
          verificationStatus: qItem.verificationStatus,
          explanation: truncateText(qItem.explanation, 2000),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    await updateDoc(doc(db, 'documents', docId), {
      ...docMetaPatch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function deleteQueryInBatches(
  buildQuery: () => ReturnType<typeof query>
): Promise<void> {
  while (true) {
    const snap = await getDocs(buildQuery());
    if (snap.empty) break;
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    if (snap.size < 200) break;
  }
}

export async function deleteStudyDocument(uid: string, docId: string): Promise<void> {
  if (isGuestOwner(uid)) {
    const store = readGuestStore();
    store.documents = store.documents.filter((d) => d.id !== docId);
    delete store.questionsByDoc[docId];
    store.tests = store.tests.filter((t) => t.docId !== docId);
    store.attempts = store.attempts.filter((a) => a.docId !== docId);
    writeGuestStore(store);
    return;
  }

  const path = `documents/${docId}`;
  try {
    // Cascade-delete all questions (no 500 cap), linked attempts, and linked tests owned by uid.
    await deleteQueryInBatches(() =>
      query(collection(db, 'documents', docId, 'questions'), where('ownerId', '==', uid), limit(200))
    );
    await deleteQueryInBatches(() =>
      query(
        collection(db, 'attempts'),
        where('ownerId', '==', uid),
        where('docId', '==', docId),
        limit(200)
      )
    );
    await deleteQueryInBatches(() =>
      query(
        collection(db, 'tests'),
        where('ownerId', '==', uid),
        where('docId', '==', docId),
        limit(200)
      )
    );
    await deleteDoc(doc(db, 'documents', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Tests ----------
export async function loadUserTests(uid: string): Promise<GeneratedTest[]> {
  if (isGuestOwner(uid)) {
    return [...readGuestStore().tests].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  const path = 'tests';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => normalizeDocData<GeneratedTest>(d.data()))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createGeneratedTest(testItem: GeneratedTest): Promise<void> {
  if (isGuestOwner(testItem.ownerId)) {
    const store = readGuestStore();
    store.tests = [testItem, ...store.tests.filter((t) => t.id !== testItem.id)];
    writeGuestStore(store);
    return;
  }

  const path = `tests/${testItem.id}`;
  try {
    await setDoc(doc(db, 'tests', testItem.id), {
      id: testItem.id,
      ownerId: testItem.ownerId,
      docId: testItem.docId,
      title: truncateText(testItem.title, 200),
      subject: truncateText(testItem.subject, 120),
      questionCount: testItem.questionCount,
      timeLimitMinutes: testItem.timeLimitMinutes,
      randomizeQuestions: testItem.randomizeQuestions,
      randomizeOptions: testItem.randomizeOptions,
      mode: testItem.mode,
      status: testItem.status,
      lastScorePercent: testItem.lastScorePercent,
      attemptCount: testItem.attemptCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGeneratedTest(
  testItem: GeneratedTest,
  patch: Partial<
    Pick<
      GeneratedTest,
      | 'title'
      | 'subject'
      | 'questionCount'
      | 'timeLimitMinutes'
      | 'randomizeQuestions'
      | 'randomizeOptions'
      | 'mode'
      | 'status'
      | 'lastScorePercent'
      | 'attemptCount'
    >
  >
): Promise<void> {
  if (isGuestOwner(testItem.ownerId)) {
    const store = readGuestStore();
    store.tests = store.tests.map((t) =>
      t.id === testItem.id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t
    );
    writeGuestStore(store);
    return;
  }

  const path = `tests/${testItem.id}`;
  try {
    await updateDoc(doc(db, 'tests', testItem.id), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGeneratedTest(uid: string, testId: string): Promise<void> {
  if (isGuestOwner(uid)) {
    const store = readGuestStore();
    store.tests = store.tests.filter((t) => t.id !== testId);
    store.attempts = store.attempts.filter((a) => a.testId !== testId);
    writeGuestStore(store);
    return;
  }
  const path = `tests/${testId}`;
  try {
    await deleteQueryInBatches(() =>
      query(
        collection(db, 'attempts'),
        where('ownerId', '==', uid),
        where('testId', '==', testId),
        limit(200)
      )
    );
    await deleteDoc(doc(db, 'tests', testId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Attempts ----------
export async function loadUserAttempts(uid: string): Promise<TestAttempt[]> {
  if (isGuestOwner(uid)) {
    return [...readGuestStore().attempts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  const path = 'attempts';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => normalizeDocData<TestAttempt>(d.data()))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTestAttempt(attempt: TestAttempt): Promise<void> {
  if (isGuestOwner(attempt.ownerId)) {
    const store = readGuestStore();
    store.attempts = [attempt, ...store.attempts.filter((a) => a.id !== attempt.id)];
    writeGuestStore(store);
    return;
  }

  const path = `attempts/${attempt.id}`;
  try {
    await setDoc(doc(db, 'attempts', attempt.id), {
      id: attempt.id,
      ownerId: attempt.ownerId,
      testId: attempt.testId,
      docId: attempt.docId,
      testTitle: truncateText(attempt.testTitle, 200),
      subject: truncateText(attempt.subject, 120),
      mode: attempt.mode,
      questionIds: attempt.questionIds.slice(0, 200),
      answers: attempt.answers,
      optionOrderSeed: attempt.optionOrderSeed,
      randomizeOptions: attempt.randomizeOptions,
      currentIndex: attempt.currentIndex,
      timeLimitSeconds: attempt.timeLimitSeconds,
      remainingSeconds: attempt.remainingSeconds,
      timeSpentSeconds: attempt.timeSpentSeconds,
      totalQuestions: attempt.totalQuestions,
      correctCount: attempt.correctCount,
      incorrectCount: attempt.incorrectCount,
      unansweredCount: attempt.unansweredCount,
      scorePercent: attempt.scorePercent,
      status: attempt.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTestAttempt(
  attempt: TestAttempt,
  patch: Partial<
    Pick<
      TestAttempt,
      | 'answers'
      | 'currentIndex'
      | 'remainingSeconds'
      | 'timeSpentSeconds'
      | 'correctCount'
      | 'incorrectCount'
      | 'unansweredCount'
      | 'scorePercent'
      | 'status'
    >
  >
): Promise<void> {
  if (isGuestOwner(attempt.ownerId)) {
    const store = readGuestStore();
    store.attempts = store.attempts.map((a) =>
      a.id === attempt.id ? { ...a, ...patch, updatedAt: new Date().toISOString() } : a
    );
    writeGuestStore(store);
    return;
  }

  const path = `attempts/${attempt.id}`;
  try {
    await updateDoc(doc(db, 'attempts', attempt.id), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeAttemptWithTestUpdate(
  attempt: TestAttempt,
  attemptPatch: {
    answers: Record<string, string>;
    timeSpentSeconds: number;
    remainingSeconds: number;
    correctCount: number;
    incorrectCount: number;
    unansweredCount: number;
    scorePercent: number;
    status: 'completed';
  },
  linkedTest: GeneratedTest | null,
  testPatch?: {
    status: 'completed';
    lastScorePercent: number;
    attemptCount: number;
  }
): Promise<void> {
  if (isGuestOwner(attempt.ownerId)) {
    const store = readGuestStore();
    const now = new Date().toISOString();
    store.attempts = store.attempts.map((a) =>
      a.id === attempt.id ? { ...a, ...attemptPatch, updatedAt: now } : a
    );
    if (linkedTest && testPatch) {
      store.tests = store.tests.map((t) =>
        t.id === linkedTest.id ? { ...t, ...testPatch, updatedAt: now } : t
      );
    }
    writeGuestStore(store);
    return;
  }

  const path = `attempts/${attempt.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'attempts', attempt.id), {
      ...attemptPatch,
      updatedAt: serverTimestamp(),
    });
    if (linkedTest && testPatch) {
      batch.update(doc(db, 'tests', linkedTest.id), {
        ...testPatch,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTestAttempt(uid: string, attemptId: string): Promise<void> {
  if (isGuestOwner(uid)) {
    const store = readGuestStore();
    store.attempts = store.attempts.filter((a) => a.id !== attemptId);
    writeGuestStore(store);
    return;
  }
  const path = `attempts/${attemptId}`;
  try {
    await deleteDoc(doc(db, 'attempts', attemptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
