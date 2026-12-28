import React, { useState } from 'react';
import { ArrowLeft, Loader2, Lock, Sparkles } from 'lucide-react';
import { BRAND_LOGO_URL } from '../i18n';

interface AuthPageProps {
  onGoogleSignIn: () => Promise<void>;
  onContinueAsGuest: () => void;
  onBack: () => void;
}

export function AuthPage({
  onGoogleSignIn,
  onContinueAsGuest,
  onBack,
}: AuthPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setError('Kirish oynasi yopildi. Qayta urinib ko‘ring.');
      } else if (msg.includes('popup-blocked')) {
        setError('Brauzer qalqib chiquvchi oynani blokladi. Ruxsat berib qayta urining.');
      } else {
        setError('Google orqali kirishda xatolik yuz berdi. Qayta urinib ko‘ring.');
      }
    } finally {
      setLoading(false);
    }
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
        <div className="w-full max-w-md bg-white border border-[#E5DDF5] rounded-3xl p-7 sm:p-9 shadow-sm">
          <div className="text-center mb-7">
            <img
              src={BRAND_LOGO_URL}
              alt="Sessiya Uz logotipi"
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-2xl object-cover mx-auto mb-4 shadow-md"
            />
            <h1 className="font-display text-2xl font-extrabold text-[#210B42]">
              Sessiya Uz’ga xush kelibsiz
            </h1>
            <p className="text-sm text-[#5A4C78] mt-1.5">
              Shaxsiy hujjatlar va testlar kutubxonangizga kiring yoki yangi profil yarating.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-[#9D174D] text-xs leading-relaxed"
            >
              {error}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogle}
              className="w-full flex items-center justify-center gap-3 px-5 py-3.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Ulanmoqda...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#FFFFFF"
                      d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.5c-.2 1.2-1 2.3-2.1 3v2.5h3.4c2-1.8 3-4.5 3-7.4z"
                    />
                    <path
                      fill="#FBCFE8"
                      d="M12 22c2.7 0 5-.9 6.7-2.4l-3.4-2.5c-.9.6-2 1-3.3 1-2.6 0-4.8-1.7-5.5-4H3v2.6C4.7 19.9 8.1 22 12 22z"
                    />
                    <path
                      fill="#FDE68A"
                      d="M6.5 14.1c-.2-.6-.3-1.3-.3-2.1s.1-1.5.3-2.1V7.3H3C2.4 8.7 2 10.3 2 12s.4 3.3 1 4.7l3.5-2.6z"
                    />
                    <path
                      fill="#C4B5FD"
                      d="M12 6c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 3 14.7 2 12 2 8.1 2 4.7 4.1 3 7.3l3.5 2.6C7.2 7.7 9.4 6 12 6z"
                    />
                  </svg>
                  <span>Google bilan kirish / ro‘yxatdan o‘tish</span>
                </>
              )}
            </button>

            <div className="relative py-2 flex items-center">
              <div className="flex-1 border-t border-[#EAE3F7]" />
              <span className="px-3 text-xs text-[#8A7AA8]">yoki</span>
              <div className="flex-1 border-t border-[#EAE3F7]" />
            </div>

            <button
              type="button"
              onClick={onContinueAsGuest}
              className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#F6F3FC] border border-[#E2D9F4] text-[#3B1870] text-sm font-semibold hover:bg-[#EDE8F8] transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#B97706]" />
              <span>Sinov rejimida davom etish (mahalliy)</span>
            </button>
          </div>

          <div className="mt-6 pt-5 border-t border-[#F1ECFA] space-y-2.5 text-xs text-[#6B5D8A] leading-relaxed">
            <div className="flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-[#4A1F91] shrink-0 mt-0.5" />
              <span>
                Google orqali kirganingizda barcha hujjatlaringiz, savollaringiz va natijalaringiz
                faqat sizga ko‘rinadigan xavfsiz bulut bazasida saqlanadi.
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
