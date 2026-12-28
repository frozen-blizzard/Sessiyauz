import React, { useState } from 'react';
import { CheckCircle2, Globe, Save, ShieldCheck } from 'lucide-react';
import { PLAN_BLUEPRINTS } from '../i18n';
import type { SupportedLanguage, UserProfile } from '../types/models';

interface ProfilePageProps {
  profile: UserProfile;
  isGuest: boolean;
  onSaveProfile: (patch: {
    displayName: string;
    university: string;
    faculty: string;
    course: string;
    language: SupportedLanguage;
  }) => Promise<void>;
}

export function ProfilePage({ profile, isGuest, onSaveProfile }: ProfilePageProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [university, setUniversity] = useState(profile.university);
  const [faculty, setFaculty] = useState(profile.faculty);
  const [course, setCourse] = useState(profile.course);
  const [language, setLanguage] = useState<SupportedLanguage>(profile.language);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Ismingizni kiriting.');
      return;
    }
    setError(null);
    setSavedNotice(false);
    setSaving(true);
    try {
      await onSaveProfile({
        displayName: displayName.trim(),
        university: university.trim(),
        faculty: faculty.trim(),
        course: course.trim(),
        language,
      });
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profilni saqlab bo‘lmadi.');
    } finally {
      setSaving(false);
    }
  };

  const quotaPercent = Math.min(
    100,
    Math.round((profile.aiUsedThisMonth / Math.max(1, profile.aiMonthlyLimit)) * 100)
  );

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#210B42] tracking-tight">
          Profil va sozlamalar
        </h1>
        <p className="text-sm text-[#5A4C78] mt-1">
          Talaba ma’lumotlaringiz, til sozlamalari va AI foydalanish kvotasi.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-[#EAE3F7] rounded-2xl p-6 sm:p-8 space-y-5">
        {error && (
          <div role="alert" className="p-3.5 rounded-xl bg-[#FDF2F8] border border-[#FBCFE8] text-xs text-[#9D174D]">
            {error}
          </div>
        )}
        {savedNotice && (
          <div className="flex items-center gap-2 p-3.5 rounded-xl bg-[#ECFDF5] text-xs font-semibold text-[#065F46]">
            <CheckCircle2 className="w-4 h-4" />
            <span>O‘zgarishlar muvaffaqiyatli saqlandi.</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-sm font-semibold text-[#210B42] mb-1.5">
              Ism va familiya
            </label>
            <input
              id="prof-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[#D8CEEE] text-sm text-[#210B42]"
            />
          </div>

          <div>
            <label htmlFor="prof-email" className="block text-sm font-semibold text-[#210B42] mb-1.5">
              Elektron pochta
            </label>
            <input
              id="prof-email"
              type="email"
              value={profile.email}
              disabled
              className="w-full px-4 py-2.5 rounded-xl border border-[#EAE3F7] bg-[#F8F6FC] text-sm text-[#736593]"
            />
          </div>

          <div>
            <label htmlFor="prof-uni" className="block text-sm font-semibold text-[#210B42] mb-1.5">
              Oliy ta’lim muassasasi
            </label>
            <input
              id="prof-uni"
              type="text"
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
              placeholder="Masalan: TATU, O‘zMU, TDIU..."
              className="w-full px-4 py-2.5 rounded-xl border border-[#D8CEEE] text-sm text-[#210B42]"
            />
          </div>

          <div>
            <label htmlFor="prof-faculty" className="block text-sm font-semibold text-[#210B42] mb-1.5">
              Fakultet / yo‘nalish
            </label>
            <input
              id="prof-faculty"
              type="text"
              value={faculty}
              onChange={(e) => setFaculty(e.target.value)}
              placeholder="Masalan: Dasturiy injiniring"
              className="w-full px-4 py-2.5 rounded-xl border border-[#D8CEEE] text-sm text-[#210B42]"
            />
          </div>

          <div>
            <label htmlFor="prof-course" className="block text-sm font-semibold text-[#210B42] mb-1.5">
              Kurs
            </label>
            <select
              id="prof-course"
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[#D8CEEE] text-sm bg-white text-[#210B42]"
            >
              <option value="">Tanlanmagan</option>
              <option value="1-kurs">1-kurs</option>
              <option value="2-kurs">2-kurs</option>
              <option value="3-kurs">3-kurs</option>
              <option value="4-kurs">4-kurs</option>
              <option value="Magistratura">Magistratura</option>
            </select>
          </div>

          <div>
            <label htmlFor="prof-lang" className="flex items-center gap-1.5 text-sm font-semibold text-[#210B42] mb-1.5">
              <Globe className="w-4 h-4 text-[#6333B5]" />
              Interfeys tili
            </label>
            <select
              id="prof-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="w-full px-4 py-2.5 rounded-xl border border-[#D8CEEE] text-sm bg-white text-[#210B42]"
            >
              <option value="uz">O‘zbekcha (lotin)</option>
              <option value="ru">Русский (qisman tarjima)</option>
              <option value="en">English (qisman tarjima)</option>
            </select>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between gap-4">
          <p className="text-xs text-[#736593] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#4A1F91]" />
            <span>
              {isGuest ? 'Ma’lumotlar faqat shu brauzerda saqlanmoqda' : 'Shaxsiy bulut profili faol'}
            </span>
          </p>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</span>
          </button>
        </div>
      </form>

      {/* AI Quota & Future Monetization Structure (no payments active in MVP) */}
      <div className="space-y-4">
        <div className="bg-white border border-[#EAE3F7] rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="font-bold text-[#210B42]">Oylik AI kvotasi</span>
            <span className="font-mono font-semibold text-[#4A1F91] tabular-nums">
              {profile.aiUsedThisMonth} / {profile.aiMonthlyLimit} so‘rov
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#EDE8F8] overflow-hidden">
            <div
              className="h-full bg-[#4A1F91] rounded-full transition-all"
              style={{ width: `${quotaPercent}%` }}
            />
          </div>
          <p className="text-xs text-[#736593]">
            Hozirgi MVP bosqichida barcha asosiy funksiyalar bepul ishlaydi. Kelajakdagi tariflar strukturasi quyida ko‘rsatilgan (to‘lovlar ulanmagan).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PLAN_BLUEPRINTS.map((plan) => {
            const isCurrent = plan.id === profile.plan;
            return (
              <div
                key={plan.id}
                className={`rounded-2xl p-6 border ${
                  isCurrent
                    ? 'bg-[#EDE8F8]/55 border-[#6333B5]'
                    : 'bg-white border-[#EAE3F7]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h2 className="font-display text-base font-bold text-[#210B42]">{plan.name}</h2>
                  <span className="text-xs font-semibold text-[#6333B5]">
                    {plan.futurePriceLabel}
                  </span>
                </div>
                <p className="text-xs text-[#5A4C78] mb-4">{plan.description}</p>
                <ul className="space-y-2 text-xs text-[#392B59]">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#4A1F91] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
