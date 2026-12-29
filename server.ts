import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { GoogleGenAI } from '@google/genai';
import { initializeApp, getApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { z } from 'zod';
import { detectFileKind, truncateText } from './src/utils/quizLogic.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const isServerless = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);

const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-helium').trim();
const AI_TIMEOUT_MS = Math.min(240_000, Math.max(15_000, Number(process.env.AI_TIMEOUT_MS || 85_000)));
const DEFAULT_UPLOAD_MB = process.env.VERCEL ? 4 : 15;
const MAX_UPLOAD_MB = Math.min(20, Math.max(1, Number(process.env.MAX_UPLOAD_MB || DEFAULT_UPLOAD_MB)));
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

// Load public Firebase projectId safely without requiring a Service Account or IAM.
// Note: projectId-only initializeApp supports verifyIdToken(token) via Google public certs.
function resolveFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID?.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId?.trim()) return parsed.projectId.trim();
    }
  } catch (err) {
    console.error('[Firebase config read error]:', err);
  }
  return '';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();
const adminApp = FIREBASE_PROJECT_ID
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: FIREBASE_PROJECT_ID })
  : null;
const adminAuth = adminApp ? getAuth(adminApp) : null;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

interface AuthedRequest extends Request {
  authUid?: string;
  authEmail?: string;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Basic security headers + provider-independent CORS allowlist (no wildcard on authenticated APIs)
const allowedOrigins = new Set(
  [process.env.APP_URL, ...(process.env.ALLOWED_ORIGINS || '').split(',')]
    .map((v) => (v || '').trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const origin = req.headers.origin?.replace(/\/+$/, '');
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

app.use(express.json({ limit: '2mb' }));

// Secondary best-effort per-instance throttle (NOT global across serverless cold starts/instances).
// Primary protection against cost overrun is verified auth + strict request caps + free-tier API limits.
interface RateBucket {
  timestamps: number[];
}
const uidBuckets = new Map<string, RateBucket>();
const ipBuckets = new Map<string, RateBucket>();

function checkInMemoryRateLimit(
  map: Map<string, RateBucket>,
  key: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const bucket = map.get(key) || { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
  if (bucket.timestamps.length >= maxRequests) {
    map.set(key, bucket);
    return false;
  }
  bucket.timestamps.push(now);
  map.set(key, bucket);
  if (map.size > 5000) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  return true;
}

async function requireVerifiedAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!adminAuth) {
    return res.status(503).json({
      error: 'Autentifikatsiya xizmati sozlanmagan (FIREBASE_PROJECT_ID topilmadi).',
    });
  }

  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'AI funksiyalaridan foydalanish uchun tizimga kiring.',
      code: 'AUTH_REQUIRED',
    });
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({
      error: 'Kirish tokeni topilmadi. Qayta tizimga kiring.',
      code: 'AUTH_REQUIRED',
    });
  }

  try {
    // Note: checkRevoked is intentionally false because Starter Tier has no Auth IAM access.
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      return res.status(403).json({
        error:
          'AI funksiyalaridan foydalanish uchun elektron pochtangizni tasdiqlang yoki Google bilan kiring.',
        code: 'EMAIL_NOT_VERIFIED',
      });
    }

    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (
      !checkInMemoryRateLimit(uidBuckets, decoded.uid, 20, 60_000) ||
      !checkInMemoryRateLimit(ipBuckets, clientIp, 40, 60_000)
    ) {
      return res.status(429).json({
        error: 'So‘rovlar juda tez yuborilmoqda. Biroz kutib qayta urinib ko‘ring.',
        code: 'RATE_LIMITED',
      });
    }

    req.authUid = decoded.uid;
    req.authEmail = decoded.email;
    return next();
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const isExpired = code.includes('expired');
    return res.status(401).json({
      error: isExpired
        ? 'Sessiya muddati tugagan. Qayta urinib ko‘ring yoki tizimga qayta kiring.'
        : 'Kirish tasdiqlanmadi. Iltimos, qayta tizimga kiring.',
      code: 'INVALID_TOKEN',
    });
  }
}

function requireApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim().length < 5) {
    res.status(503).json({
      error:
        'AI xizmati uchun GEMINI_API_KEY sozlanmagan. Server muhit o‘zgaruvchilarini tekshiring.',
    });
    return false;
  }
  return true;
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('AI_REQUEST_TIMEOUT')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function handleGeminiError(err: unknown, res: Response, fallbackMessage: string) {
  const message = err instanceof Error ? err.message : String(err);
  console.error('[Gemini API error]:', message);

  if (message.includes('AI_REQUEST_TIMEOUT')) {
    return res.status(504).json({
      error:
        'AI javobi kutilgan vaqtdan uzoq davom etdi. Kichikroq fayl yoki kamroq savollar bilan qayta urinib ko‘ring.',
      code: 'TIMEOUT',
    });
  }
  if (
    message.includes('API_KEY_INVALID') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('403')
  ) {
    return res.status(403).json({
      error: 'GEMINI_API_KEY yaroqsiz yoki ruxsat berilmagan. Server sozlamalarini tekshiring.',
    });
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return res.status(429).json({
      error:
        'Bepul AI so‘rovlar kvotasi vaqtincha tugadi. Birozdan so‘ng qayta urinib ko‘ring.',
      code: 'QUOTA_EXHAUSTED',
    });
  }
  return res.status(500).json({ error: fallbackMessage });
}

function strictParseJson<T>(raw: string | undefined): { ok: true; data: T } | { ok: false } {
  if (!raw || !raw.trim()) return { ok: false };
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return { ok: true, data: JSON.parse(cleaned) as T };
  } catch {
    return { ok: false };
  }
}

async function extractTextFromPptx(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  const parts: string[] = [];
  for (const slideName of slideFiles) {
    const xml = await zip.files[slideName].async('text');
    const paragraphs = xml.split(/<\/a:p>/i);
    const slideLines: string[] = [];
    for (const p of paragraphs) {
      const matches = [...p.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi)];
      const line = matches
        .map((m) =>
          m[1]
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
        )
        .join('')
        .trim();
      if (line) slideLines.push(line);
    }
    if (slideLines.length > 0) {
      parts.push(slideLines.join('\n'));
    }
  }
  return parts.join('\n\n');
}

const extractionSchema = {
  type: 'object',
  properties: {
    rawTextExcerpt: {
      type: 'string',
      description:
        'Short plain-text excerpt from the document (up to 12000 chars) for study reference and later AI question generation.',
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description:
        'Any warnings in Uzbek (Latin script) about illegible pages, missing options, or incomplete answer keys.',
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          number: { type: 'integer' },
          text: { type: 'string' },
          options: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', description: 'Option letter such as A, B, C, D, E' },
                text: { type: 'string' },
              },
              required: ['id', 'text'],
            },
          },
          originalAnswerId: {
            type: 'string',
            description:
              'Only if an answer key or marked correct option explicitly exists in the document; otherwise empty string.',
          },
          explanation: {
            type: 'string',
            description: 'Existing explanation from the document if present; otherwise empty string.',
          },
        },
        required: ['number', 'text', 'options', 'originalAnswerId', 'explanation'],
      },
    },
  },
  required: ['rawTextExcerpt', 'warnings', 'questions'],
};

const suggestionSchema = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          aiSuggestedAnswerId: {
            type: 'string',
            description: 'Option ID (A, B, C, D, etc.) or empty string if impossible to decide.',
          },
          aiConfidence: {
            type: 'string',
            enum: ['high', 'medium', 'uncertain'],
            description:
              'Use "uncertain" if the question is ambiguous, incomplete, or you are not confident.',
          },
          aiExplanation: {
            type: 'string',
            description:
              'Brief, natural explanation in Uzbek (Latin script) justifying the suggested answer.',
          },
        },
        required: ['id', 'aiSuggestedAnswerId', 'aiConfidence', 'aiExplanation'],
      },
    },
  },
  required: ['suggestions'],
};

const generateQuestionsSchema = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          options: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                text: { type: 'string' },
              },
              required: ['id', 'text'],
            },
          },
          aiSuggestedAnswerId: { type: 'string' },
          aiConfidence: { type: 'string', enum: ['high', 'medium', 'uncertain'] },
          aiExplanation: { type: 'string' },
        },
        required: ['text', 'options', 'aiSuggestedAnswerId', 'aiConfidence', 'aiExplanation'],
      },
    },
  },
  required: ['questions'],
};

const EXTRACTION_SYSTEM_INSTRUCTION = `Sen Sessiya Uz platformasi uchun hujjatlardan test savollarini aniq ajratib oluvchi mutaxassissan.
QAT'IY QOIDALAR:
1. Savol matni va javob variantlarini hujjatda qanday bo‘lsa, ASL HOLIDA saqla (o‘zgartirma, qisqartirma, tarjima qilma).
2. HECH QACHON o‘zingdan savol to‘qima yoki mavjud bo‘lmagan variantlarni o‘ylab topma. Agar hujjatda test savollari bo‘lmasa, "questions": [] qaytar.
3. Agar hujjatda javoblar kaliti (masalan "1-A, 2-C", belgilangan/tagiga chizilgan/yulduzchali variant, yoki alohida "Javoblar:" jadvali) bo‘lsa, uni originalAnswerId ga yoz (faqat bitta harf: A, B, C, D, E). Agar aniq javob kaliti bo‘lmasa, originalAnswerId ni "" (bo‘sh qator) qilib qoldir!
4. Hujjatdagi mavjud izoh bo‘lsa explanation ga yoz, bo‘lmasa "" qoldir.
5. Barcha warnings (ogohlantirishlar) o‘zbek tilida (lotin yozuvida) bo‘lsin.
6. Har bir savolning variantlarini kamida 2 ta, ko‘pi bilan 6 ta id ("A", "B", "C", ...) bilan ajrat.
7. rawTextExcerpt maydoniga hujjat matnidan qisqacha (ko‘pi bilan 12000 belgilik) parcha kirit.`;

function normalizeExtractedQuestions(
  rawQuestions: Array<{
    number?: number;
    text?: string;
    options?: Array<{ id?: string; text?: string }>;
    originalAnswerId?: string;
    explanation?: string;
  }>
) {
  return (rawQuestions || [])
    .map((q, idx) => {
      const opts = (q.options || [])
        .filter((o) => o && typeof o.text === 'string' && o.text.trim().length > 0)
        .slice(0, 6)
        .map((o, optIdx) => ({
          id:
            String(o.id || String.fromCharCode(65 + optIdx))
              .trim()
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, '')
              .slice(0, 4) || String.fromCharCode(65 + optIdx),
          text: truncateText(o.text!.trim(), 1000),
        }));

      const validOptionIds = new Set(opts.map((o) => o.id));
      const rawKey = String(q.originalAnswerId || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 4);

      return {
        number: typeof q.number === 'number' && q.number >= 1 ? Math.floor(q.number) : idx + 1,
        text: truncateText(String(q.text || '').trim(), 4000),
        options: opts,
        originalAnswerId: validOptionIds.has(rawKey) ? rawKey : '',
        explanation: truncateText(String(q.explanation || '').trim(), 2000),
      };
    })
    .filter((q) => q.text.length > 0 && q.options.length >= 2);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 5),
    authConfigured: Boolean(adminAuth),
    authRequired: true,
    maxUploadMb: MAX_UPLOAD_MB,
    model: GEMINI_MODEL,
  });
});

// Handle multipart file upload (PDF/JPG/PNG OCR or DOCX/TXT/PPTX)
app.post(
  '/api/documents/extract',
  requireVerifiedAuth,
  (req: Request, res: Response, next: NextFunction) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        if ((err as { code?: string })?.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            error: `Fayl hajmi ${MAX_UPLOAD_MB} MB dan oshmasligi kerak. Kattaroq PDF/rasmlarni siqib yoki bo‘lib yuklang.`,
          });
        }
        return res.status(400).json({ error: 'Faylni qabul qilishda xatolik yuz berdi.' });
      }
      next();
    });
  },
  async (req: AuthedRequest, res: Response) => {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'Hech qanday fayl yuklanmadi.' });
    }

    const originalName =
      Buffer.from(file.originalname, 'latin1').toString('utf8') || file.originalname;
    const fileKind = detectFileKind(originalName, file.mimetype);

    if (fileKind === 'other') {
      return res.status(400).json({
        error: `Qo‘llab-quvvatlanmaydigan fayl formati: "${originalName}". Faqat PDF, DOCX, TXT, PPTX, JPG yoki PNG yuklang.`,
      });
    }

    if (file.size === 0) {
      return res.status(400).json({ error: 'Yuklangan fayl bo‘sh.' });
    }

    if (!requireApiKey(res)) return;

    try {
      let interaction;

      if (fileKind === 'pdf' || fileKind === 'jpg' || fileKind === 'png') {
        const mimeType =
          fileKind === 'pdf'
            ? 'application/pdf'
            : fileKind === 'png'
            ? 'image/png'
            : 'image/jpeg';

        const base64Data = file.buffer.toString('base64');
        const block =
          fileKind === 'pdf'
            ? { type: 'document' as const, mime_type: mimeType, data: base64Data }
            : { type: 'image' as const, mime_type: mimeType, data: base64Data };

        interaction = await withTimeout(
          ai.interactions.create({
            model: GEMINI_MODEL,
            system_instruction: EXTRACTION_SYSTEM_INSTRUCTION,
            generation_config: { thinking_level: 'low' },
            input: [
              block,
              {
                type: 'text',
                text: `Fayl nomi: "${originalName}". Ushbu hujjat/rasmdan OCR orqali matnni o‘qib, barcha test savollari, variantlari, mavjud javob kalitlari va izohlarni aniq ajratib ol. Agar savollar bo‘lmasa, bo‘sh ro‘yxat qaytar va rawTextExcerpt ga o‘qilgan matnni yoz.`,
              },
            ],
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: extractionSchema,
            },
          }),
          AI_TIMEOUT_MS
        );
      } else {
        let extractedText = '';
        if (fileKind === 'txt') {
          extractedText = file.buffer.toString('utf8');
        } else if (fileKind === 'docx') {
          const result = await mammoth.extractRawText({ buffer: file.buffer });
          extractedText = result.value || '';
        } else if (fileKind === 'pptx') {
          extractedText = await extractTextFromPptx(file.buffer);
        }

        const trimmedText = extractedText.trim();
        if (!trimmedText) {
          return res.status(422).json({
            error: `"${originalName}" faylidan matn o‘qib bo‘lmadi. Fayl bo‘sh yoki faqat rasmlardan iborat bo‘lishi mumkin.`,
          });
        }

        const clippedForPrompt = truncateText(trimmedText, 30000);
        const wasTruncated = trimmedText.length > 30000;
        interaction = await withTimeout(
          ai.interactions.create({
            model: GEMINI_MODEL,
            system_instruction: EXTRACTION_SYSTEM_INSTRUCTION,
            generation_config: { thinking_level: 'low' },
            input: `Fayl nomi: "${originalName}".\n\nHujjat matni:\n"""\n${clippedForPrompt}\n"""`,
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: extractionSchema,
            },
          }),
          AI_TIMEOUT_MS
        );

        const parsedCheck = strictParseJson<{
          rawTextExcerpt?: string;
          warnings?: string[];
          questions?: Array<{
            number?: number;
            text?: string;
            options?: Array<{ id?: string; text?: string }>;
            originalAnswerId?: string;
            explanation?: string;
          }>;
        }>(interaction.output_text);

        if (!parsedCheck.ok) {
          return res.status(502).json({
            error: 'AI javobi to‘liq yoki to‘g‘ri formatda kelmadi. Qayta urinib ko‘ring.',
            code: 'MALFORMED_AI_RESPONSE',
          });
        }

        const normalizedQuestions = normalizeExtractedQuestions(parsedCheck.data.questions || []);
        const warnings = Array.isArray(parsedCheck.data.warnings)
          ? parsedCheck.data.warnings.filter((w) => typeof w === 'string')
          : [];
        if (wasTruncated) {
          warnings.unshift(
            'Hujjat juda katta bo‘lgani uchun qisman tahlil qilindi. To‘liq tahlil uchun faylni qismlarga bo‘lib yuklang.'
          );
        }

        if (normalizedQuestions.length === 0) {
          return res.status(422).json({
            error:
              warnings[0] ||
              `"${originalName}" faylida test savollari topilmadi. Faylda savollar va variantlar (A, B, C, D) aniq yozilganligini tekshiring.`,
            rawTextExcerpt: truncateText(String(parsedCheck.data.rawTextExcerpt || ''), 18000),
            warnings,
          });
        }

        return res.json({
          fileName: originalName,
          fileType: fileKind,
          fileSize: file.size,
          rawTextExcerpt: truncateText(String(parsedCheck.data.rawTextExcerpt || ''), 18000),
          hasOriginalAnswerKey: normalizedQuestions.some((q) => q.originalAnswerId.length > 0),
          warnings,
          questions: normalizedQuestions,
        });
      }

      const parsed = strictParseJson<{
        rawTextExcerpt?: string;
        warnings?: string[];
        questions?: Array<{
          number?: number;
          text?: string;
          options?: Array<{ id?: string; text?: string }>;
          originalAnswerId?: string;
          explanation?: string;
        }>;
      }>(interaction.output_text);

      if (!parsed.ok) {
        return res.status(502).json({
          error: 'AI javobi to‘liq yoki to‘g‘ri formatda kelmadi. Qayta urinib ko‘ring.',
          code: 'MALFORMED_AI_RESPONSE',
        });
      }

      const normalizedQuestions = normalizeExtractedQuestions(parsed.data.questions || []);
      const hasOriginalAnswerKey = normalizedQuestions.some((q) => q.originalAnswerId.length > 0);
      const warnings = Array.isArray(parsed.data.warnings)
        ? parsed.data.warnings.filter((w) => typeof w === 'string')
        : [];

      if (normalizedQuestions.length === 0) {
        return res.status(422).json({
          error:
            warnings[0] ||
            `"${originalName}" faylida test savollari topilmadi. Faylda savollar va variantlar (A, B, C, D) aniq yozilganligini tekshiring.`,
          rawTextExcerpt: truncateText(String(parsed.data.rawTextExcerpt || ''), 18000),
          warnings,
        });
      }

      return res.json({
        fileName: originalName,
        fileType: fileKind,
        fileSize: file.size,
        rawTextExcerpt: truncateText(String(parsed.data.rawTextExcerpt || ''), 18000),
        hasOriginalAnswerKey,
        warnings,
        questions: normalizedQuestions,
      });
    } catch (err) {
      return handleGeminiError(
        err,
        res,
        `"${originalName}" faylini qayta ishlashda xatolik yuz berdi. Fayl buzilmaganligini tekshirib, qayta urinib ko‘ring.`
      );
    }
  }
);

// Lightweight JSON chunk extraction for client-extracted TXT / DOCX / PPTX (avoids 4.5MB limit & 60K clipping)
const extractTextChunkSchema = z.object({
  fileName: z.string().min(1).max(240),
  fileType: z.enum(['txt', 'docx', 'pptx']),
  text: z.string().min(10).max(25_000),
  chunkIndex: z.number().int().min(0).max(100),
  chunkTotal: z.number().int().min(1).max(100),
});

app.post('/api/documents/extract-text', requireVerifiedAuth, async (req: AuthedRequest, res: Response) => {
  if (!requireApiKey(res)) return;

  const parsedBody = extractTextChunkSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ error: 'Matn qismi noto‘g‘ri formatda yuborildi.' });
  }

  const { fileName, fileType, text, chunkIndex, chunkTotal } = parsedBody.data;
  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: EXTRACTION_SYSTEM_INSTRUCTION,
        generation_config: { thinking_level: 'low' },
        input: `Fayl nomi: "${fileName}" (qism ${chunkIndex + 1}/${chunkTotal}). Ushbu matn qismidagi BARCHA test savollarini, variantlarini, mavjud javob kalitlarini va izohlarni ajratib ol. Agar bu qismda savollar bo‘lmasa bo‘sh ro‘yxat qaytar.\n\nMatn:\n"""\n${text}\n"""`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: extractionSchema,
        },
      }),
      AI_TIMEOUT_MS
    );

    const parsed = strictParseJson<{
      rawTextExcerpt?: string;
      warnings?: string[];
      questions?: Array<{
        number?: number;
        text?: string;
        options?: Array<{ id?: string; text?: string }>;
        originalAnswerId?: string;
        explanation?: string;
      }>;
    }>(interaction.output_text);

    if (!parsed.ok) {
      return res.status(502).json({
        error: `AI javobi ${chunkIndex + 1}-qismda noto‘g‘ri formatda keldi. Qayta urinib ko‘ring.`,
        code: 'MALFORMED_AI_RESPONSE',
      });
    }

    const normalizedQuestions = normalizeExtractedQuestions(parsed.data.questions || []);
    const warnings = Array.isArray(parsed.data.warnings)
      ? parsed.data.warnings.filter((w) => typeof w === 'string')
      : [];

    return res.json({
      fileName,
      fileType,
      chunkIndex,
      chunkTotal,
      rawTextExcerpt: truncateText(String(parsed.data.rawTextExcerpt || text.slice(0, 3000)), 12000),
      hasOriginalAnswerKey: normalizedQuestions.some((q) => q.originalAnswerId.length > 0),
      warnings,
      questions: normalizedQuestions,
    });
  } catch (err) {
    return handleGeminiError(
      err,
      res,
      `"${fileName}" faylining ${chunkIndex + 1}-qismini tahlil qilishda xatolik yuz berdi.`
    );
  }
});

const questionBatchSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        text: z.string().min(1).max(4000),
        options: z
          .array(
            z.object({
              id: z.string().min(1).max(16),
              text: z.string().min(1).max(1000),
            })
          )
          .min(2)
          .max(6),
      })
    )
    .min(1)
    .max(25),
  sourceContext: z.string().max(12000).optional(),
});

async function runAnswerAnalysis(req: AuthedRequest, res: Response, mode: 'suggest' | 'compare') {
  if (!requireApiKey(res)) return;

  const parsedBody = questionBatchSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ error: 'Savollar ma’lumoti noto‘g‘ri formatda yuborildi (max 25 savol).' });
  }

  // For 'compare', originalAnswerId is NEVER sent to Gemini so AI performs independent analysis.
  const promptQuestions = parsedBody.data.questions.map((q) => ({
    id: q.id,
    text: q.text,
    options: q.options,
  }));
  const trimmedContext = (parsedBody.data.sourceContext || '').trim().slice(0, 6000);
  const contextSection = trimmedContext
    ? `\n\nQo‘shimcha o‘quv materiali (kontekst uchun, agar savolga tegishli bo‘lsa foydalaning):\n"""\n${trimmedContext}\n"""`
    : '';

  const systemInstruction =
    mode === 'compare'
      ? `Sen mustaqil imtihon ekspertisan. Har bir test savolini mustaqil ravishda tahlil qilib, eng to‘g‘ri variant harfini tanla va o‘zbek tilida (lotin yozuvida) qisqa, aniq izoh yoz. Agar savol noaniq, yetishmovchilikli yoki ishonching komil bo‘lmasa, aiConfidence ni "uncertain" deb belgila. Hech qachon shubhali javobni tasdiqlangan fakt sifatida ko‘rsatma.`
      : `Sen Sessiya Uz platformasining AI o‘quv yordamchisisan. Har bir test savolini (va agar berilgan bo‘lsa o‘quv materialini) tahlil qilib, eng ehtimoliy to‘g‘ri javobni taklif qil va o‘zbek tilida (lotin yozuvida) qisqa tushuntirish ber. Agar savol noaniq, kontekst yetarli emas yoki javobga to‘liq ishonching komil bo‘lmasa, aiConfidence qiymatini albatta "uncertain" deb belgila.`;

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        input: `Quyidagi test savollarini tahlil qiling va har bir "id" uchun JSON natija qaytaring:\n${JSON.stringify(promptQuestions)}${contextSection}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: suggestionSchema,
        },
      }),
      AI_TIMEOUT_MS
    );

    const parsed = strictParseJson<{
      suggestions?: Array<{
        id?: string;
        aiSuggestedAnswerId?: string;
        aiConfidence?: 'high' | 'medium' | 'uncertain';
        aiExplanation?: string;
      }>;
    }>(interaction.output_text);

    if (!parsed.ok) {
      return res.status(502).json({
        error: 'AI javobi noto‘g‘ri yoki qisqargan formatda qaytdi. Qayta urinib ko‘ring.',
        code: 'MALFORMED_AI_RESPONSE',
      });
    }

    const validMap = new Map(
      parsedBody.data.questions.map((q) => [q.id, new Set(q.options.map((o) => o.id.toUpperCase()))])
    );
    const suggestions = (parsed.data.suggestions || [])
      .filter((s) => s.id && validMap.has(s.id))
      .map((s) => {
        const opts = validMap.get(s.id!)!;
        const ans = String(s.aiSuggestedAnswerId || '').trim().toUpperCase();
        const confidence =
          s.aiConfidence === 'high' || s.aiConfidence === 'medium' || s.aiConfidence === 'uncertain'
            ? s.aiConfidence
            : 'uncertain';
        return {
          id: s.id!,
          aiSuggestedAnswerId: opts.has(ans) ? ans : '',
          aiConfidence: opts.has(ans) ? confidence : 'uncertain',
          aiExplanation: truncateText(String(s.aiExplanation || '').trim(), 2000),
        };
      });

    if (suggestions.length === 0) {
      return res.status(502).json({
        error: 'AI birorta ham savolga javob qaytarmadi. Qayta urinib ko‘ring.',
        code: 'EMPTY_AI_RESPONSE',
      });
    }

    return res.json({ suggestions });
  } catch (err) {
    return handleGeminiError(err, res, 'AI javoblarni tahlil qilishda xatolik yuz berdi.');
  }
}

app.post('/api/ai/suggest-answers', requireVerifiedAuth, (req, res) =>
  runAnswerAnalysis(req as AuthedRequest, res, 'suggest')
);
app.post('/api/ai/compare-answers', requireVerifiedAuth, (req, res) =>
  runAnswerAnalysis(req as AuthedRequest, res, 'compare')
);

const generateSchema = z.object({
  subject: z.string().max(120).optional().default('Umumiy fan'),
  sourceText: z.string().min(30).max(20000),
  count: z.number().int().min(1).max(15),
  difficulty: z.enum(['easy', 'medium', 'hard']),
});

app.post('/api/ai/generate-questions', requireVerifiedAuth, async (req: AuthedRequest, res: Response) => {
  if (!requireApiKey(res)) return;

  const parsedBody = generateSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({
      error:
        'Qo‘shimcha savol yaratish uchun yetarli manba matni va sozlamalar kiriting (kamida 30 belgi).',
    });
  }

  const { subject, sourceText, count, difficulty } = parsedBody.data;
  const difficultyLabel =
    difficulty === 'easy' ? 'Oson (Easy)' : difficulty === 'medium' ? 'O‘rtacha (Medium)' : 'Qiyin (Hard)';

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: `Sen universitet imtihonlari uchun sifatli test savollari tuzuvchi ekspert-o‘qituvchisan.
Faqat berilgan o‘quv materialiga asoslanib, o‘zbek tilida (lotin yozuvida) ${count} ta yangi ko‘p tanlovli (4 ta variant: A, B, C, D) test savoli yarat.
Qiyinlik darajasi: ${difficultyLabel}.
Fan: ${subject}.
Har bir savol uchun to‘g‘ri javobni (aiSuggestedAnswerId), ishonchlilik darajasini (aiConfidence) va qisqa tushuntirishni (aiExplanation) ham yoz.`,
        generation_config: { thinking_level: 'low' },
        input: `O‘quv materiali:\n"""\n${sourceText}\n"""`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: generateQuestionsSchema,
        },
      }),
      AI_TIMEOUT_MS
    );

    const parsed = strictParseJson<{
      questions?: Array<{
        text?: string;
        options?: Array<{ id?: string; text?: string }>;
        aiSuggestedAnswerId?: string;
        aiConfidence?: 'high' | 'medium' | 'uncertain';
        aiExplanation?: string;
      }>;
    }>(interaction.output_text);

    if (!parsed.ok) {
      return res.status(502).json({
        error: 'AI yaratgan savollar noto‘g‘ri formatda qaytdi. Qayta urinib ko‘ring.',
        code: 'MALFORMED_AI_RESPONSE',
      });
    }

    const generated = (parsed.data.questions || [])
      .map((q) => {
        const opts = (q.options || [])
          .filter((o) => o && typeof o.text === 'string' && o.text.trim().length > 0)
          .slice(0, 4)
          .map((o, idx) => ({
            id: String.fromCharCode(65 + idx),
            text: truncateText(o.text!.trim(), 1000),
          }));
        const ans = String(q.aiSuggestedAnswerId || '').trim().toUpperCase();
        const valid = opts.some((o) => o.id === ans);
        return {
          text: truncateText(String(q.text || '').trim(), 4000),
          options: opts,
          aiSuggestedAnswerId: valid ? ans : '',
          aiConfidence:
            valid && (q.aiConfidence === 'high' || q.aiConfidence === 'medium')
              ? q.aiConfidence
              : 'uncertain',
          aiExplanation: truncateText(String(q.aiExplanation || '').trim(), 2000),
        };
      })
      .filter((q) => q.text.length > 0 && q.options.length >= 2);

    if (generated.length === 0) {
      return res.status(422).json({
        error:
          'Berilgan matndan yangi savollar yaratib bo‘lmadi. Batafsilroq o‘quv materiali bilan urinib ko‘ring.',
      });
    }

    return res.json({ questions: generated, difficulty });
  } catch (err) {
    return handleGeminiError(err, res, 'AI savollar yaratishda xatolik yuz berdi.');
  }
});

// Mount Vite in local dev; serve static dist/ in standalone Node.js production.
// On serverless platforms (e.g. Vercel), static assets are served by the platform CDN.
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sessiya Uz server running at http://localhost:${PORT}`);
  });
}

if (!isServerless) {
  void startServer();
}

export default app;
