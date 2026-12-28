import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  GitCompare,
  GraduationCap,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { BRAND_LOGO_URL } from '../i18n';

interface LandingPageProps {
  onGetStarted: () => void;
  onTryGuest: () => void;
}

export function LandingPage({ onGetStarted, onTryGuest }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#FAF9FE] text-[#1E1338] flex flex-col">
      {/* Top Bar Contract: exactly 3 zones (Brand — 4 single-line links — 1 primary action) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#EAE3F7]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-extrabold tracking-tight text-[#2E1259] whitespace-nowrap shrink-0"
          >
            Sessiya Uz
          </a>

          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5A4C78]"
            aria-label="Sahifa bo‘limlari"
          >
            <a href="#qanday-ishlaydi" className="hover:text-[#3B1870] transition-colors whitespace-nowrap shrink-0">
              Qanday ishlaydi
            </a>
            <a href="#tekshiruv" className="hover:text-[#3B1870] transition-colors whitespace-nowrap shrink-0">
              Javob tekshiruvi
            </a>
            <a href="#rejimlar" className="hover:text-[#3B1870] transition-colors whitespace-nowrap shrink-0">
              Test rejimlari
            </a>
            <a href="#formatlar" className="hover:text-[#3B1870] transition-colors whitespace-nowrap shrink-0">
              Formatlar
            </a>
          </nav>

          <button
            type="button"
            onClick={onGetStarted}
            className="px-4 py-2 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Boshlash
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <p className="text-sm font-semibold text-[#6333B5] tracking-normal">
                Yukla. Mashq qil. G‘alaba qozon!
              </p>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight text-[#210B42] leading-[1.08] text-balance">
                O‘z hujjatlaringizdan interaktiv testlar yarating
              </h1>

              <p className="text-base sm:text-lg text-[#564775] leading-relaxed max-w-xl">
                Sessiya Uz tayyor bazalarga bog‘lanmaydi. Imtihon fayllaringizni yuklang, to‘g‘ri
                javoblarni qo‘lda yoki AI bilan tekshiring va haqiqiy imtihon sharoitida mashq qiling.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onGetStarted}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer"
                >
                  <span>Bepul boshlash</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onTryGuest}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white border border-[#D8CEEE] text-[#3B1870] text-sm font-semibold hover:bg-[#F4EFFC] transition-colors cursor-pointer"
                >
                  <span>Ro‘yxatdan o‘tmasdan sinash</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#736593] pt-2">
                <span>PDF, DOCX, PPTX, TXT</span>
                <span aria-hidden="true">·</span>
                <span>JPG va PNG OCR</span>
                <span aria-hidden="true">·</span>
                <span>Shaxsiy xavfsiz kutubxona</span>
              </div>
            </div>

            <div className="lg:col-span-5 flex justify-center">
              <div className="relative w-full max-w-md rounded-3xl bg-gradient-to-br from-[#2E1259] via-[#4A1F91] to-[#6333B5] p-6 sm:p-8 shadow-xl shadow-[#3B1870]/15">
                <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-4 flex items-center justify-center">
                  <img
                    src={BRAND_LOGO_URL}
                    alt="Sessiya Uz — talaba mushukcha va test varag‘i logotipi"
                    referrerPolicy="no-referrer"
                    className="w-full max-w-[260px] aspect-square object-cover rounded-2xl shadow-lg"
                  />
                </div>
                <div className="mt-5 text-white flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#FDE68A]">O‘zbekiston talabalari uchun</span>
                  <span className="text-[#E9D5FF]">AI OCR + Test</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works — 3 Steps */}
        <section id="qanday-ishlaydi" className="bg-white border-y border-[#EAE3F7] py-16 lg:py-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#210B42] tracking-tight">
                Uchta aniq bosqichda imtihonga tayyor bo‘ling
              </h2>
              <p className="mt-3 text-[#5A4C78] leading-relaxed">
                Hech qanday qo‘lda ko‘chirib yozish yo‘q. Faylni tashlang va natijani nazorat ostida shakllantiring.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              <div className="p-6 rounded-2xl bg-[#FAF9FE] border border-[#EAE3F7]">
                <div className="w-10 h-10 rounded-xl bg-[#EDE8F8] text-[#4A1F91] flex items-center justify-center mb-4">
                  <Upload className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-[#210B42]">
                  01. Hujjatingizni yuklang
                </h3>
                <p className="mt-2 text-sm text-[#5A4C78] leading-relaxed">
                  PDF, DOCX, TXT, PPTX yoki skaner qilingan rasm (JPG/PNG) fayllarini yuklang.
                  Savol matnlari va variantlari asl holicha ajratib olinadi.
                </p>
              </div>

              <div className="p-6 rounded-2xl bg-[#FAF9FE] border border-[#EAE3F7]">
                <div className="w-10 h-10 rounded-xl bg-[#FDF2F8] text-[#BE185D] flex items-center justify-center mb-4">
                  <GitCompare className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-[#210B42]">
                  02. Javoblarni tasdiqlang
                </h3>
                <p className="mt-2 text-sm text-[#5A4C78] leading-relaxed">
                  To‘g‘ri javoblarni o‘zingiz belgilang, AI takliflaridan foydalaning yoki
                  mavjud kalitni AI bilan mustaqil solishtirib ko‘ring.
                </p>
              </div>

              <div className="p-6 rounded-2xl bg-[#FAF9FE] border border-[#EAE3F7]">
                <div className="w-10 h-10 rounded-xl bg-[#FEF7E0] text-[#B97706] flex items-center justify-center mb-4">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-[#210B42]">
                  03. Mashq qiling va yuting
                </h3>
                <p className="mt-2 text-sm text-[#5A4C78] leading-relaxed">
                  Mashq yoki Imtihon rejimini tanlang, xatolarni tahlil qiling va faqat
                  noto‘g‘ri javob bergan savollarni qayta ishlang.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Answer Verification Highlight */}
        <section id="tekshiruv" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#210B42] tracking-tight text-balance">
                To‘g‘ri javoblar ustidan to‘liq nazorat sizda qoladi
              </h2>
              <p className="text-[#5A4C78] leading-relaxed">
                Sessiya Uz hujjatdagi asl javob kalitini hech qachon yashirincha almashtirmaydi va
                shubhali AI javoblarini tasdiqlangan fakt sifatida ko‘rsatmaydi.
              </p>

              <ul className="space-y-3.5 pt-2">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#4A1F91] shrink-0 mt-0.5" />
                  <span className="text-sm text-[#392B59]">
                    <strong className="font-semibold text-[#210B42]">O‘zim belgilayman:</strong> har bir savolni qulay ko‘rinishda ko‘rib, javobni qo‘lda tanlang.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#4A1F91] shrink-0 mt-0.5" />
                  <span className="text-sm text-[#392B59]">
                    <strong className="font-semibold text-[#210B42]">AI belgilab bersin:</strong> tushuntirish bilan ehtimoliy javob va shubhali savollar belgisi.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#4A1F91] shrink-0 mt-0.5" />
                  <span className="text-sm text-[#392B59]">
                    <strong className="font-semibold text-[#210B42]">Mavjud javoblarni AI bilan tekshirish:</strong> tafovutlarni yonma-yon ko‘rib, yakuniy qarorni o‘zingiz tasdiqlang.
                  </span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl bg-white border border-[#E2D9F4] p-6 sm:p-7 space-y-5">
                <div className="flex items-center justify-between text-xs text-[#736593] border-b border-[#F1ECFA] pb-3">
                  <span className="font-semibold text-[#3B1870]">Savol #14 · Tafovut aniqlandi</span>
                  <span>Algoritmlar</span>
                </div>
                <p className="text-sm font-medium text-[#210B42] leading-relaxed">
                  Ikkilik qidiruv (Binary Search) algoritmining eng yomon holatdagi vaqt murakkabligi qancha?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-[#FAF9FE] border border-[#E5DDF5]">
                    <p className="text-[#736593] mb-1">Hujjatdagi asl javob</p>
                    <p className="font-semibold text-[#210B42]">C) O(n log n)</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#EDE8F8] border border-[#C4B5FD]">
                    <p className="text-[#4A1F91] mb-1">AI taklifi · Ishonchli</p>
                    <p className="font-semibold text-[#2E1259]">B) O(log n)</p>
                  </div>
                </div>
                <p className="text-xs text-[#5A4C78] leading-relaxed bg-[#FEF7E0] rounded-xl px-3.5 py-2.5">
                  Har bir qadamda qidiruv sohasi ikki barobar kamaygani sababli murakkablik O(log n) ga teng.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Modes & Formats */}
        <section id="rejimlar" className="bg-[#2E1259] text-white py-16 lg:py-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
              <div className="p-7 rounded-2xl bg-white/8 border border-white/15">
                <h3 className="font-display text-xl font-bold text-white">Mashq rejimi</h3>
                <p className="mt-2.5 text-sm text-[#E2D9F4] leading-relaxed">
                  Har bir javobdan keyin darhol to‘g‘ri yoki xato ekanini, to‘g‘ri variantni va
                  mavjud izohni ko‘rib, materialni chuqurroq o‘zlashtiring.
                </p>
              </div>

              <div className="p-7 rounded-2xl bg-white/8 border border-white/15">
                <h3 className="font-display text-xl font-bold text-white">Imtihon rejimi</h3>
                <p className="mt-2.5 text-sm text-[#E2D9F4] leading-relaxed">
                  Taymer, aralashtirilgan savollar va variantlar, yashirilgan javoblar bilan
                  haqiqiy universitet sessiyasi muhitini his qiling.
                </p>
              </div>
            </div>

            <div id="formatlar" className="mt-10 pt-8 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-[#E9D5FF]">
                <span className="inline-flex items-center gap-2">
                  <FileSearch className="w-4 h-4 text-[#F5C344]" />
                  PDF, DOCX, PPTX, TXT
                </span>
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#F9A8D4]" />
                  JPG / PNG skaner (OCR)
                </span>
              </div>

              <button
                type="button"
                onClick={onGetStarted}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#F5C344] text-[#210B42] text-sm font-bold hover:bg-[#F7CF63] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Birinchi testni yaratish</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-[#EAE3F7] py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#736593]">
          <p className="font-semibold text-[#2E1259]">Sessiya Uz — Yukla. Mashq qil. G‘alaba qozon!</p>
          <p>© {new Date().getFullYear()} Sessiya Uz. O‘zbekiston talabalari uchun.</p>
        </div>
      </footer>
    </div>
  );
}
