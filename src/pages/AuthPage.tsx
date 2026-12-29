import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Lock,
  Mail,
  Sparkles,
  User,
} from 'lucide-react';
import type { AuthCredential } from 'firebase/auth';
import { BRAND_LOGO_URL } from '../i18n';
import { mapAuthErrorToUzbek } from '../utils/quizLogic';

export interface PendingGoogleLink {
  email: string;
  credential: AuthCredential;
}

interface AuthPageProps {
  onGoogleSignIn: () => Promise<{ status: 'signed_in' | 'redirecting' }>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (email: string, password: string, displayName: string) => Promise<void>;
  onLinkAccount: (email: string, password: string, pendingCredential: AuthCredential) => Promise<void>;
  onContinueAsGuest: () => void;
  onBack: () => void;
  initialPendingLink?: PendingGoogleLink | null;
  initialError?: string | null;
  onClearInitialAuthState?: () => void;
}

function GoogleIcon() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthPage({
  onGoogleSignIn,
  onEmailSignIn,
  onEmailRegister,
  onLinkAccount,
  onContinueAsGuest,
  onBack,
  initialPendingLink = null,
  initialError = null,
  onClearInitialAuthState,
}: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState(initialPendingLink?.email || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [googleLoading, setGoogleLoading] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [pendingLink, setPendingLink] = useState<PendingGoogleLink | null>(initialPendingLink);
  const [error, setError] = useState<string | null>(initialError);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialPendingLink) {
      setPendingLink(initialPendingLink);
      setEmail(initialPendingLink.email);
      setError(null);
      setInfoNotice(
        'Bu elektron pochta manzili bilan parolli akkaunt mavjud. Google akkauntingizni bog‘lash uchun parolingizni kiriting.'
      );
    }
  }, [initialPendingLink]);

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  const busy = googleLoading || formLoading;

  const extractErrCodeOrMessage = (err: unknown): string => {
    if (err && typeof err === 'object') {
      const code = (err as { code?: string }).code;
      const msg = (err as { message?: string }).message;
      return `${code || ''} ${msg || ''}`.trim();
    }
    return String(err);
  };

  const handleSwitchMode = (nextMode: 'login' | 'register') => {
    if (busy) return;
    setMode(nextMode);
    setError(null);
    setInfoNotice(null);
    setPendingLink(null);
    onClearInitialAuthState?.();
  };

  const handleGoogle = async () => {
    setError(null);
    setInfoNotice(null);
    setGoogleLoading(true);
    try {
      const res = await onGoogleSignIn();
      if (res.status === 'redirecting') {
        setInfoNotice('Google sahifasiga yo‘naltirilmoqda...');
      }
    } catch (err) {
      const raw = extractErrCodeOrMessage(err);
      if (
        err &&
        typeof err === 'object' &&
        'pendingLink' in err &&
        (err as { pendingLink?: PendingGoogleLink }).pendingLink
      ) {
        const linkData = (err as { pendingLink: PendingGoogleLink }).pendingLink;
        setPendingLink(linkData);
        setEmail(linkData.email);
        setPassword('');
        setInfoNotice(
          'Bu elektron pochta manzili bilan parolli akkaunt mavjud. Google akkauntingizni bog‘lash uchun parolingizni kiriting.'
        );
        setGoogleLoading(false);
        return;
      }

      const mapped = mapAuthErrorToUzbek(raw);
      if (mapped.kind === 'cancelled') {
        setInfoNotice(mapped.message);
      } else {
        setError(mapped.message);
      }
      setGoogleLoading(false);
      return;
    }
    setGoogleLoading(false);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Iltimos, to‘g‘ri elektron pochta manzilini kiriting.');
      return;
    }
    if (password.length < 6) {
      setError('Parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
      return;
    }
    if (!pendingLink && mode === 'register' && displayName.trim().length < 2) {
      setError('Iltimos, ismingizni kiriting (kamida 2 ta harf).');
      return;
    }

    setFormLoading(true);
    try {
      if (pendingLink) {
        await onLinkAccount(trimmedEmail, password, pendingLink.credential);
        setPendingLink(null);
        onClearInitialAuthState?.();
      } else if (mode === 'login') {
        await onEmailSignIn(trimmedEmail, password);
      } else {
        await onEmailRegister(trimmedEmail, password, displayName.trim());
      }
    } catch (err) {
      const mapped = mapAuthErrorToUzbek(extractErrCodeOrMessage(err));
      setError(mapped.message);
    } finally {
      setFormLoading(false);
    }
  };

  const handleCancelLink = () => {
    setPendingLink(null);
    setPassword('');
    setError(null);
    setInfoNotice(null);
    onClearInitialAuthState?.();
  };

  return (
    <div className="min-h-screen bg-[#FAF9FE] flex flex-col">
      <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#5A4C78] hover:text-[#2E1259] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Bosh sahifaga qaytish</span>
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 pb-16">
        <div className="w-full max-w-md bg-white border border-[#E5DDF5] rounded-3xl p-6 sm:p-9 shadow-sm">
          <div className="text-center mb-6">
            <img
              src={BRAND_LOGO_URL}
              alt="Sessiya Uz logotipi"
              referrerPolicy="no-referrer"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover mx-auto mb-3.5 shadow-md"
            />
            <h1 className="font-display text-2xl font-extrabold text-[#210B42]">
              {pendingLink
                ? 'Akkauntlarni bog‘lash'
                : mode === 'login'
                ? 'Sessiya Uz’ga kirish'
                : 'Yangi profil yaratish'}
            </h1>
            <p className="text-sm text-[#5A4C78] mt-1.5">
              {pendingLink
                ? 'Mavjud parolli profilingizni Google bilan birlashtiring.'
                : mode === 'login'
                ? 'Hujjatlar va testlar kutubxonangizga kiring.'
                : 'Shaxsiy kutubxona oching va testlarni bulutda saqlang.'}
            </p>
          </div>

          {!pendingLink && (
            <div
              role="tablist"
              aria-label="Kirish yoki ro‘yxatdan o‘tish"
              className="grid grid-cols-2 gap-1 p-1 mb-5 rounded-xl bg-[#F6F3FC] border border-[#EAE3F7]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => handleSwitchMode('login')}
                className={`py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-[#2E1259] shadow-sm border border-[#E5DDF5]'
                    : 'text-[#6B5D8A] hover:text-[#2E1259]'
                }`}
              >
                Kirish
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => handleSwitchMode('register')}
                className={`py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-[#2E1259] shadow-sm border border-[#E5DDF5]'
                    : 'text-[#6B5D8A] hover:text-[#2E1259]'
                }`}
              >
                Ro‘yxatdan o‘tish
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-[#9D174D] text-xs leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoNotice && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 p-3.5 rounded-xl bg-[#EDE8F8] border border-[#D8CEEE] text-[#2E1259] text-xs leading-relaxed"
            >
              {pendingLink ? (
                <Link2 className="w-4 h-4 shrink-0 mt-0.5 text-[#4A1F91]" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#4A1F91]" />
              )}
              <span>{infoNotice}</span>
            </div>
          )}

          {/* Google Sign-In button shown on both Login and Register tabs */}
          {!pendingLink && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="w-full flex items-center justify-center gap-3 px-5 py-3 rounded-xl bg-white border border-[#D8CEEE] text-[#210B42] text-sm font-semibold hover:bg-[#F8F5FD] hover:border-[#B9A7E6] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-xs"
              >
                {googleLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#4A1F91]" />
                    <span>Google bilan ulanmoqda...</span>
                  </>
                ) : (
                  <>
                    <GoogleIcon />
                    <span>Google bilan davom etish</span>
                  </>
                )}
              </button>

              <div className="relative my-5 flex items-center">
                <div className="flex-1 border-t border-[#EAE3F7]" />
                <span className="px-3 text-xs text-[#8A7AA8]">yoki elektron pochta bilan</span>
                <div className="flex-1 border-t border-[#EAE3F7]" />
              </div>
            </>
          )}

          {/* Email / Password Form (also handles Google Account Linking) */}
          <form onSubmit={handleSubmitForm} className="space-y-3.5" noValidate>
            {!pendingLink && mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="block text-xs font-semibold text-[#210B42] mb-1.5"
                >
                  Ism va familiya
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#8373A5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-display-name"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    disabled={busy}
                    placeholder="Masalan: Dilshod Karimov"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#FAF9FE] border border-[#DFD6F3] text-sm text-[#210B42] placeholder:text-[#9A8BB8] focus:outline-none focus:ring-2 focus:ring-[#6333B5]/30 focus:border-[#6333B5] disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-[#210B42] mb-1.5"
              >
                Elektron pochta
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#8373A5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy || Boolean(pendingLink)}
                  placeholder="talaba@universitet.uz"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#FAF9FE] border border-[#DFD6F3] text-sm text-[#210B42] placeholder:text-[#9A8BB8] focus:outline-none focus:ring-2 focus:ring-[#6333B5]/30 focus:border-[#6333B5] disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-[#210B42] mb-1.5"
              >
                {pendingLink ? 'Mavjud akkaunt paroli' : 'Parol'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8373A5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' || pendingLink ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                  placeholder="Kamida 6 ta belgi"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#FAF9FE] border border-[#DFD6F3] text-sm text-[#210B42] placeholder:text-[#9A8BB8] focus:outline-none focus:ring-2 focus:ring-[#6333B5]/30 focus:border-[#6333B5] disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8373A5] hover:text-[#3B1870] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {formLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{pendingLink ? 'Bog‘lanmoqda...' : 'Kuting...'}</span>
                </>
              ) : (
                <span>
                  {pendingLink
                    ? 'Google bilan bog‘lash va kirish'
                    : mode === 'login'
                    ? 'Kirish'
                    : 'Ro‘yxatdan o‘tish'}
                </span>
              )}
            </button>

            {pendingLink && (
              <button
                type="button"
                onClick={handleCancelLink}
                disabled={busy}
                className="w-full py-2.5 rounded-xl text-xs font-semibold text-[#5A4C78] hover:text-[#210B42] hover:bg-[#F6F3FC] transition-colors cursor-pointer"
              >
                Bekor qilish va boshqa usul tanlash
              </button>
            )}
          </form>

          <div className="mt-5 pt-4 border-t border-[#F1ECFA]">
            <button
              type="button"
              onClick={onContinueAsGuest}
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#F6F3FC] border border-[#E2D9F4] text-[#3B1870] text-sm font-semibold hover:bg-[#EDE8F8] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#B97706]" />
              <span>Sinov rejimida davom etish (mahalliy)</span>
            </button>
          </div>

          <div className="mt-5 pt-4 border-t border-[#F1ECFA] space-y-2 text-xs text-[#6B5D8A] leading-relaxed">
            <div className="flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-[#4A1F91] shrink-0 mt-0.5" />
              <span>
                Google yoki profilingiz orqali kirganingizda barcha hujjatlaringiz, savollaringiz va
                natijalaringiz faqat sizga ko‘rinadigan xavfsiz bulut bazasida saqlanadi.
              </span>
            </div>
            <p className="text-[11px] text-[#8373A5]">
              Sinov rejimi faqat shu brauzerda mahalliy saqlaydi; fayl tahlili va AI funksiyalari
              to‘liq ishlaydi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
