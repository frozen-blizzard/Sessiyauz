# Sessiya Uz — Deployment & Portability Guide

Sessiya Uz keeps a **standard React/Vite frontend** and a **portable Node.js 22 + Express backend (`server.ts`)**. No hosting-provider SDKs are required inside `src/` or `server.ts`.

---

## 1. Option A — Vercel Hobby ($0 Initial Launch)

1. Push the repository to GitHub (confirm `.env*` files are ignored and no secrets are committed).
2. Import the repository in **Vercel** (`Add New → Project`).
3. Confirm settings (auto-read from `vercel.json`):
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Fluid Compute:** Enabled (required for `maxDuration: 300` on Hobby).
4. Add Environment Variables under **Project Settings → Environment Variables** (Production & Preview):
   - `GEMINI_API_KEY` *(server-only — keep on Gemini API **free tier** with no billing attached for strict $0 cost)*
   - `GEMINI_MODEL` *(optional, default `gemini-helium`)*
   - `APP_URL` *(e.g. `https://your-project.vercel.app`)*
   - `NODE_ENV=production`
   - `MAX_UPLOAD_MB=4` *(matches Vercel's 4.5 MB request body limit)*
   - `FIREBASE_PROJECT_ID=nomadic-mind-6tpdm` *(optional; defaults to `firebase-applet-config.json`)*
   - **No Service Account JSON is required** for ID-token verification (`verifyIdToken`).
5. After deployment, add the live Vercel domain (e.g. `your-project.vercel.app` and any custom domain) to **Firebase Console → Authentication → Settings → Authorized domains**.

### Vercel Hobby Limitations
- **4.5 MB request body limit (`413`)**: Direct PDF/JPG/PNG OCR uploads are capped at **4 MB**. Larger `TXT`, `DOCX`, and `PPTX` files are extracted in the browser and sent as small text chunks automatically.
- **300s max duration (Fluid Compute)**: Large 200+ question banks run in 25-question batches with 90s client timeouts, retries, and per-batch Firestore checkpointing.
- **Personal/non-commercial terms**: Upgrade hosting before launching paid subscriptions.
- **Mobile `signInWithRedirect` cookies**: Test Google Sign-In on real iOS Safari and Android Chrome. If cross-origin cookie partitioning affects redirect login, configure a custom `authDomain` or proxy `/__/auth/*`.

---

## 2. Alternative Portable Node.js Hosts (Render, Railway, Fly.io, VPS, Docker)

Because `server.ts` exports standard Express and calls `app.listen(PORT, '0.0.0.0')` whenever `VERCEL`/`AWS_LAMBDA_FUNCTION_NAME`/`NETLIFY` are unset, migration requires **no code rewrite**:

1. Set Node runtime to **22.x** (`engines.node: "22.x"`).
2. **Build command:** `npm install && npm run build`
3. **Start command:** `npm start` (`node server.ts`, runs with Node 22 native TypeScript support)
4. Set environment variables (`GEMINI_API_KEY`, `NODE_ENV=production`, `PORT`, `APP_URL`, optional `ALLOWED_ORIGINS`, `MAX_UPLOAD_MB=15`, `GEMINI_MODEL`, `FIREBASE_PROJECT_ID`).
5. If hosting frontend and backend on **separate domains**, set `VITE_API_BASE_URL=https://api.yourdomain.com` when building the frontend and add the frontend origin to `ALLOWED_ORIGINS` on the backend.
6. Remove or ignore `vercel.json` and `api/index.ts`.

---

## 3. Manual Firebase Console Checklist (Spark / Starter Tier)

- Enable **Google** sign-in provider and publish the **OAuth consent screen** (Testing mode blocks general users).
- Enable **Email/Password** provider if using password login/registration/account linking.
- Add every production and preview URL to **Authorized domains**.
- Keep **Cloud Storage for Firebase** unused/locked down on Spark (creating/using default Storage buckets requires upgrading to Blaze).
- Test login, logout, page refresh, and mobile redirect on real devices.

---

## 4. Honest Security Limitations ($0 Starter Tier Mode)

- **Backend Auth Verification**: Every AI endpoint verifies RS256 Firebase ID tokens via `firebase-admin/auth` `verifyIdToken(token)` using Google public keys (**no IAM / no Service Account** needed) and requires `email_verified === true`.
- **No Token Revocation Check**: `verifyIdToken(token, true)` requires IAM and is unavailable on Starter Tier; revoked tokens remain valid until expiry (up to 1 hour).
- **Client-Side Quota Is Not Tamper-Proof**: Monthly AI usage (`aiUsedThisMonth`) is updated via client-side Firestore `runTransaction()` and hardened `firestore.rules` (`+1` only, capped at `aiMonthlyLimit`, cannot decrease). However, a malicious **verified** user can call `/api/*` directly and skip the client increment because the backend has no Firestore IAM access on Starter Tier.
- **Secondary In-Memory Throttling**: Per-UID/per-IP burst limits live in server memory and reset across serverless cold starts or parallel instances.
- **Cost Ceiling**: Keeping `GEMINI_API_KEY` on the Gemini API **free tier** (no billing account) provides the hard `$0` ceiling. Do not attach billing until moving to a user-owned backend database/quota store with server-side atomic enforcement.
