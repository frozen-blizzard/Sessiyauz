import JSZip from 'jszip';
import { detectFileKind } from '../utils/quizLogic';

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractXmlTextRuns(xml: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`, 'g');
  const parts: string[] = [];
  let match: RegExpExecArray | null = regex.exec(xml);
  while (match !== null) {
    parts.push(decodeXmlEntities(match[1]));
    match = regex.exec(xml);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts raw text directly in the browser for text-based formats (TXT, DOCX, PPTX)
 * so large question banks can be sent as small JSON chunks without hitting serverless
 * multipart payload size limits (e.g., 4.5 MB on Vercel Hobby) or requiring Cloud Storage.
 * Returns null when the format requires server-side OCR/parsing (PDF, JPG, PNG) or on fallback.
 */
export async function extractTextClientSide(file: File): Promise<string | null> {
  const kind = detectFileKind(file.name, file.type);

  if (kind === 'txt') {
    const text = await file.text();
    return text.trim() || null;
  }

  if (kind === 'docx') {
    const buffer = await file.arrayBuffer();
    try {
      const mammothModule = (await import('mammoth/mammoth.browser.js')) as {
        default?: { extractRawText: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> };
        extractRawText?: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
      };
      const extractor = mammothModule.extractRawText || mammothModule.default?.extractRawText;
      if (extractor) {
        const res = await extractor({ arrayBuffer: buffer });
        const text = (res?.value || '').trim();
        if (text.length >= 20) return text;
      }
    } catch {
      // Fallback to direct DOCX XML extraction below
    }

    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file('word/document.xml')?.async('text');
    if (!docXml) return null;
    const paragraphs = docXml
      .split(/<\/w:p>/)
      .map((block) => extractXmlTextRuns(block, 'w:t'))
      .filter(Boolean);
    const combined = paragraphs.join('\n').trim();
    return combined.length >= 20 ? combined : null;
  }

  if (kind === 'pptx') {
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
        const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
        return numA - numB;
      });
    const slideTexts: string[] = [];
    for (const slideName of slideFiles) {
      const xml = await zip.file(slideName)?.async('text');
      if (!xml) continue;
      const slideLines = xml
        .split(/<\/a:p>/)
        .map((block) => extractXmlTextRuns(block, 'a:t'))
        .filter(Boolean);
      if (slideLines.length > 0) {
        slideTexts.push(slideLines.join('\n'));
      }
    }
    const combined = slideTexts.join('\n\n').trim();
    return combined.length >= 20 ? combined : null;
  }

  return null;
}
