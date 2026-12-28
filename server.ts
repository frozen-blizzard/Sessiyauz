import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { detectFileKind, truncateText } from './src/utils/quizLogic.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const app = express();
app.use(express.json({ limit: '6mb' }));

function requireApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim().length < 5) {
    res.status(503).json({
      error:
        'AI xizmati uchun GEMINI_API_KEY sozlanmagan. Iltimos, AI Studio Settings > Secrets bo‘limida kalit mavjudligini tekshiring.',
    });
    return false;
  }
  return true;
}

function handleGeminiError(err: unknown, res: Response, fallbackMessage: string) {
  const message = err instanceof Error ? err.message : String(err);
  console.error('[Gemini API error]:', message);

  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
    return res.status(403).json({
      error:
        'GEMINI_API_KEY yaroqsiz yoki ruxsat berilmagan. Settings > Secrets bo‘limida API kalitni tekshiring.',
    });
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return res.status(429).json({
      error:
        'AI so‘rovlar kvotasi vaqtincha tugadi. Birozdan so‘ng qayta urinib ko‘ring.',
    });
  }
  return res.status(500).json({ error: fallbackMessage });
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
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
      description: 'Short plain-text excerpt from the document (up to 15000 chars) for study reference and later AI question generation.',
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'Any warnings in Uzbek (Latin script) about illegible pages, missing options, or incomplete answer keys.',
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
            description: 'Only if an answer key or marked correct option explicitly exists in the document; otherwise empty string.',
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
          aiSuggestedAnswerId: { type: 'string', description: 'Option ID (A, B, C, D, etc.) or empty string if impossible to decide.' },
          aiConfidence: {
            type: 'string',
            enum: ['high', 'medium', 'uncertain'],
            description: 'Use "uncertain" if the question is ambiguous, incomplete, or you are not confident.',
          },
          aiExplanation: {
            type: 'string',
            description: 'Brief, natural explanation in Uzbek (Latin script) justifying the suggested answer.',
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

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 5),
  });
});

app.post('/api/documents/extract', upload.single('file'), async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ error: 'Hech qanday fayl yuklanmadi.' });
  }

  const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8') || file.originalname;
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

  const systemInstruction = `Sen Sessiya Uz platformasi uchun hujjatlardan test savollarini aniq ajratib oluvchi mutaxassissan.
QAT'IY QOIDALAR:
1. Savol matni va javob variantlarini hujjatda qanday bo‘lsa, ASL HOLIDA saqla (o‘zgartirma, qisqartirma, tarjima qilma).
2. HECH QACHON o‘zingdan savol to‘qima yoki mavjud bo‘lmagan variantlarni o‘ylab topma. Agar hujjatda test savollari bo‘lmasa, "questions": [] qaytar.
3. Agar hujjatda javoblar kaliti (masalan "1-A, 2-C", belgilangan/tagiga chizilgan/yulduzchali variant, yoki alohida "Javoblar:" jadvali) bo‘lsa, uni originalAnswerId ga yoz (faqat bitta harf: A, B, C, D, E). Agar aniq javob kaliti bo‘lmasa, originalAnswerId ni "" (bo‘sh qator) qilib qoldir!
4. Hujjatdagi mavjud izoh bo‘lsa explanation ga yoz, bo‘lmasa "" qoldir.
5. Barcha warnings (ogohlantirishlar) o‘zbek tilida (lotin yozuvida) bo‘lsin.
6. Har bir savolning variantlarini kamida 2 ta, ko‘pi bilan 6 ta id ("A", "B", "C", ...) bilan ajrat.
7. rawTextExcerpt maydoniga hujjat matnidan qisqacha (ko‘pi bilan 12000 belgilik) parcha kirit.`;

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

      interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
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
      });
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

      const clippedForPrompt = truncateText(trimmedText, 60000);
      interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        input: `Fayl nomi: "${originalName}".\n\nHujjat matni:\n"""\n${clippedForPrompt}\n"""`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: extractionSchema,
        },
      });
    }

    const parsed = safeParseJson<{
      rawTextExcerpt?: string;
      warnings?: string[];
      questions?: Array<{
        number?: number;
        text?: string;
        options?: Array<{ id?: string; text?: string }>;
        originalAnswerId?: string;
        explanation?: string;
      }>;
    }>(interaction.output_text, { rawTextExcerpt: '', warnings: [], questions: [] });

    const normalizedQuestions = (parsed.questions || [])
      .map((q, idx) => {
        const opts = (q.options || [])
          .filter((o) => o && typeof o.text === 'string' && o.text.trim().length > 0)
          .slice(0, 6)
          .map((o, optIdx) => ({
            id: String(o.id || String.fromCharCode(65 + optIdx))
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

    const hasOriginalAnswerKey = normalizedQuestions.some((q) => q.originalAnswerId.length > 0);
    const warnings = Array.isArray(parsed.warnings) ? parsed.warnings.filter((w) => typeof w === 'string') : [];

    if (normalizedQuestions.length === 0) {
      return res.status(422).json({
        error:
          warnings[0] ||
          `"${originalName}" faylida test savollari topilmadi. Faylda savollar va variantlar (A, B, C, D) aniq yozilganligini tekshiring.`,
        rawTextExcerpt: truncateText(String(parsed.rawTextExcerpt || ''), 18000),
        warnings,
      });
    }

    return res.json({
      fileName: originalName,
      fileType: fileKind,
      fileSize: file.size,
      rawTextExcerpt: truncateText(String(parsed.rawTextExcerpt || ''), 18000),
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
    .max(50),
});

async function runAnswerAnalysis(req: Request, res: Response, mode: 'suggest' | 'compare') {
  if (!requireApiKey(res)) return;

  const parsedBody = questionBatchSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ error: 'Savollar ma’lumoti noto‘g‘ri formatda yuborildi.' });
  }

  // Note: For 'compare', originalAnswerId is intentionally NEVER sent to Gemini
  // so AI performs a genuinely independent analysis without anchoring bias.
  const promptQuestions = parsedBody.data.questions.map((q) => ({
    id: q.id,
    text: q.text,
    options: q.options,
  }));

  const systemInstruction =
    mode === 'compare'
      ? `Sen mustaqil imtihon ekspertisan. Har bir test savolini mustaqil ravishda tahlil qilib, eng to‘g‘ri variant harfini tanla va o‘zbek tilida (lotin yozuvida) qisqa, aniq izoh yoz. Agar savol noaniq, yetishmovchilikli yoki ishonching komil bo‘lmasa, aiConfidence ni "uncertain" deb belgila. Hech qachon shubhali javobni tasdiqlangan fakt sifatida ko‘rsatma.`
      : `Sen Sessiya Uz platformasining AI o‘quv yordamchisisan. Har bir test savolini tahlil qilib, eng ehtimoliy to‘g‘ri javobni taklif qil va o‘zbek tilida (lotin yozuvida) qisqa tushuntirish ber. Agar savol noaniq, kontekst yetarli emas yoki javobga to‘liq ishonching komil bo‘lmasa, aiConfidence qiymatini albatta "uncertain" deb belgila.`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      input: `Quyidagi test savollarini tahlil qiling va har bir "id" uchun JSON natija qaytaring:\n${JSON.stringify(promptQuestions)}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: suggestionSchema,
      },
    });

    const parsed = safeParseJson<{
      suggestions?: Array<{
        id?: string;
        aiSuggestedAnswerId?: string;
        aiConfidence?: 'high' | 'medium' | 'uncertain';
        aiExplanation?: string;
      }>;
    }>(interaction.output_text, { suggestions: [] });

    const validMap = new Map(parsedBody.data.questions.map((q) => [q.id, new Set(q.options.map((o) => o.id.toUpperCase()))]));
    const suggestions = (parsed.suggestions || [])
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

    return res.json({ suggestions });
  } catch (err) {
    return handleGeminiError(err, res, 'AI javoblarni tahlil qilishda xatolik yuz berdi.');
  }
}

app.post('/api/ai/suggest-answers', (req, res) => runAnswerAnalysis(req, res, 'suggest'));
app.post('/api/ai/compare-answers', (req, res) => runAnswerAnalysis(req, res, 'compare'));

const generateSchema = z.object({
  subject: z.string().max(120).optional().default('Umumiy fan'),
  sourceText: z.string().min(30).max(20000),
  count: z.number().int().min(1).max(15),
  difficulty: z.enum(['easy', 'medium', 'hard']),
});

app.post('/api/ai/generate-questions', async (req: Request, res: Response) => {
  if (!requireApiKey(res)) return;

  const parsedBody = generateSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({
      error: 'Qo‘shimcha savol yaratish uchun yetarli manba matni va sozlamalar kiriting (kamida 30 belgi).',
    });
  }

  const { subject, sourceText, count, difficulty } = parsedBody.data;
  const difficultyLabel =
    difficulty === 'easy' ? 'Oson (Easy)' : difficulty === 'medium' ? 'O‘rtacha (Medium)' : 'Qiyin (Hard)';

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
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
    });

    const parsed = safeParseJson<{
      questions?: Array<{
        text?: string;
        options?: Array<{ id?: string; text?: string }>;
        aiSuggestedAnswerId?: string;
        aiConfidence?: 'high' | 'medium' | 'uncertain';
        aiExplanation?: string;
      }>;
    }>(interaction.output_text, { questions: [] });

    const generated = (parsed.questions || [])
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
        error: 'Berilgan matndan yangi savollar yaratib bo‘lmadi. Batafsilroq o‘quv materiali bilan urinib ko‘ring.',
      });
    }

    return res.json({ questions: generated, difficulty });
  } catch (err) {
    return handleGeminiError(err, res, 'AI savollar yaratishda xatolik yuz berdi.');
  }
});

// Mount Vite in dev, static dist in production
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

startServer();
