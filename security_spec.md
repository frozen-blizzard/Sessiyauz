# Sessiya Uz — Firestore Security Specification

## 1. Data Invariants
1. **Owner Isolation**: Every user profile (`/users/{userId}`), document (`/documents/{docId}`), question (`/documents/{docId}/questions/{questionId}`), test (`/tests/{testId}`), and attempt (`/attempts/{attemptId}`) belongs strictly to a single authenticated Firebase user (`request.auth.uid`). Cross-user reads, lists, updates, or deletes are denied.
2. **PII Protection**: Student emails and academic profile details live solely in `/users/{userId}`, readable and writable only by `userId == request.auth.uid`.
3. **Immutable Original Answer Key**: `originalAnswerId` on extracted questions cannot be altered after creation. Users only update `finalAnswerId`, `verificationStatus`, `aiSuggestedAnswerId`, `aiConfidence`, `aiExplanation`, `explanation`, `text`, `options`, and `updatedAt`.
4. **Master Gate Sync**: Every question under `/documents/{docId}/questions/{questionId}` requires the parent `/documents/{docId}` to exist and belong to `request.auth.uid`.
5. **Terminal Attempt Lock**: Once a `/attempts/{attemptId}` reaches `status == 'completed'`, it is immutable and cannot be modified again (users start a new attempt to retry).
6. **Plan & Quota Guard**: Users cannot self-upgrade `plan` from `'free'` to `'premium'` or raise `aiMonthlyLimit` from client SDK.
7. **Temporal & ID Integrity**: All document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` chars. `createdAt` and `updatedAt` must equal `request.time`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Identity Spoof on Document Create**: User A submits `ownerId: "userB"` -> DENIED.
2. **Cross-User Profile Read**: User A reads `/users/userB` -> DENIED.
3. **Self-Upgrade Plan**: User A updates `/users/userA` with `{ plan: "premium", aiMonthlyLimit: 99999 }` -> DENIED.
4. **Shadow Field Injection**: User A creates `/tests/t1` with extra field `isVerified: true` -> DENIED (`hasOnly`).
5. **Unbounded Array Poisoning**: User A creates `/attempts/a1` with `questionIds` of length 250 -> DENIED (`size() <= 200`).
6. **Long ID Poisoning**: User A creates `/documents/` + `'a'.repeat(200)` -> DENIED (`isValidId`).
7. **Original Answer Key Tampering**: User A updates question changing `originalAnswerId` from `"A"` to `"C"` -> DENIED (`immutable`).
8. **Mutating Completed Attempt**: User A updates `/attempts/a1` where `existing().status == 'completed'` -> DENIED.
9. **Spoofed Timestamp**: User A creates `/documents/d1` with `createdAt: "2020-01-01T00:00:00Z"` -> DENIED (`request.time`).
10. **Unverified Email Write**: User with `email_verified: false` creates `/documents/d1` -> DENIED.
11. **Unscoped List Query**: User A lists `/documents` without `where('ownerId', '==', uid)` -> DENIED.
12. **Orphan Question Creation**: User A creates `/documents/nonexistent/questions/q1` -> DENIED (`exists` + owner check).
