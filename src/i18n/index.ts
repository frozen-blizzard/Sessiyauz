import type { PlanBlueprint, SupportedLanguage } from '../types/models';

export const BRAND_LOGO_URL =
  '/assets/aistudio/file_00000000ddc491f4b7881f01dc02eeac_4e5d09ad.png';

export const PLAN_BLUEPRINTS: PlanBlueprint[] = [
  {
    id: 'free',
    name: 'Bepul (Hozirgi MVP)',
    description: 'Talabalar uchun kundalik tayyorgarlik va shaxsiy test kutubxonasi.',
    monthlyAiQuota: 50,
    maxFileSizeMb: 15,
    futurePriceLabel: '0 so‘m / oy',
    features: [
      'Shaxsiy hujjatlar va testlar kutubxonasi',
      'PDF, DOCX, TXT, PPTX va rasm fayllarini yuklash',
      'Qo‘lda javob belgilash (cheksiz)',
      'Oyiga 50 tagacha AI tahlil va savol yaratish so‘rovi',
      'Mashq va imtihon rejimlari hamda natijalar tarixi',
    ],
  },
  {
    id: 'premium',
    name: 'Premium (Tez kunda)',
    description: 'Katta hajmdagi sessiya materiallari va kengaytirilgan AI kvotasi uchun.',
    monthlyAiQuota: 500,
    maxFileSizeMb: 50,
    futurePriceLabel: 'Rejalashtirilmoqda',
    features: [
      'Oyiga 500 ta AI tekshiruv va savol generatsiyasi',
      '50 MB gacha ko‘p sahifali skaner hujjatlar (OCR)',
      'Kengaytirilgan fanlar bo‘yicha tahliliy hisobotlar',
      'Oylik va yillik obuna imkoniyati (keyingi bosqichda)',
    ],
  },
];

export const TRANSLATIONS: Record<
  SupportedLanguage,
  {
    brand: string;
    tagline: string;
    nav: {
      dashboard: string;
      upload: string;
      library: string;
      profile: string;
      logout: string;
      login: string;
    };
    verificationQuestion: string;
    verificationOptions: {
      manualTitle: string;
      manualDesc: string;
      aiSuggestTitle: string;
      aiSuggestDesc: string;
      aiCompareTitle: string;
      aiCompareDesc: string;
    };
    modes: {
      practice: string;
      exam: string;
    };
    sourceLabels: {
      document: string;
      ai_generated: string;
    };
  }
> = {
  uz: {
    brand: 'Sessiya Uz',
    tagline: 'Yukla. Mashq qil. G‘alaba qozon!',
    nav: {
      dashboard: 'Bosh panel',
      upload: 'Fayl yuklash',
      library: 'Kutubxonam',
      profile: 'Profil',
      logout: 'Chiqish',
      login: 'Kirish',
    },
    verificationQuestion: 'To‘g‘ri javoblarni kim belgilaydi?',
    verificationOptions: {
      manualTitle: 'O‘zim belgilayman',
      manualDesc:
        'Barcha savollar va variantlar chiqarib olinadi. Siz har bir savol uchun to‘g‘ri javobni qo‘lda tanlab saqlaysiz.',
      aiSuggestTitle: 'AI belgilab bersin',
      aiSuggestDesc:
        'AI har bir savolni tahlil qilib, eng ehtimoliy javob va izohni taklif qiladi. Shubhali javoblar alohida belgilanadi.',
      aiCompareTitle: 'Mavjud javoblarni AI bilan tekshirish',
      aiCompareDesc:
        'Hujjatdagi asl javoblar saqlanib qoladi, AI esa ularni mustaqil tekshirib, tafovutlarni yonma-yon ko‘rsatadi.',
    },
    modes: {
      practice: 'Mashq rejimi',
      exam: 'Imtihon rejimi',
    },
    sourceLabels: {
      document: 'Hujjatdan olingan',
      ai_generated: 'AI yaratgan savol',
    },
  },
  ru: {
    brand: 'Sessiya Uz',
    tagline: 'Загружай. Тренируйся. Побеждай!',
    nav: {
      dashboard: 'Панель',
      upload: 'Загрузка',
      library: 'Библиотека',
      profile: 'Профиль',
      logout: 'Выйти',
      login: 'Войти',
    },
    verificationQuestion: 'Кто определяет правильные ответы?',
    verificationOptions: {
      manualTitle: 'Укажу вручную',
      manualDesc: 'Извлечённые вопросы отображаются для ручной разметки ответов.',
      aiSuggestTitle: 'Подберёт ИИ',
      aiSuggestDesc: 'ИИ предложит ответы с пояснениями и отметит сомнительные случаи.',
      aiCompareTitle: 'Проверить существующие ключи с ИИ',
      aiCompareDesc: 'Исходные ключи сохраняются; ИИ сравнивает и подсвечивает расхождения.',
    },
    modes: {
      practice: 'Режим практики',
      exam: 'Режим экзамена',
    },
    sourceLabels: {
      document: 'Из документа',
      ai_generated: 'Создано ИИ',
    },
  },
  en: {
    brand: 'Sessiya Uz',
    tagline: 'Upload. Practice. Conquer!',
    nav: {
      dashboard: 'Dashboard',
      upload: 'Upload',
      library: 'Library',
      profile: 'Profile',
      logout: 'Sign out',
      login: 'Sign in',
    },
    verificationQuestion: 'Who marks the correct answers?',
    verificationOptions: {
      manualTitle: 'I will mark them myself',
      manualDesc: 'Review extracted questions and manually select the correct answer for each.',
      aiSuggestTitle: 'Let AI suggest answers',
      aiSuggestDesc: 'AI suggests the likeliest answer with explanations and flags uncertain items.',
      aiCompareTitle: 'Verify existing key with AI',
      aiCompareDesc: 'Preserve the original answer key, compare independently, and highlight disagreements.',
    },
    modes: {
      practice: 'Practice Mode',
      exam: 'Exam Mode',
    },
    sourceLabels: {
      document: 'From document',
      ai_generated: 'AI generated',
    },
  },
};

export function t(lang: SupportedLanguage = 'uz') {
  return TRANSLATIONS[lang] ?? TRANSLATIONS.uz;
}
