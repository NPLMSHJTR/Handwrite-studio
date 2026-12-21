import type { PaperOrientation, PaperSizeId, TypographyConfig } from '../types';

export interface PaperDimensions {
  id: PaperSizeId;
  label: string;
  detail: string;
  width: number; // Logical px at 1x (96 DPI equivalent)
  height: number;
}

export const PAPER_DIMENSIONS: Record<PaperSizeId, PaperDimensions> = {
  a4: { id: 'a4', label: 'A4 标准纸', detail: '210 × 297 mm', width: 794, height: 1123 },
  a5: { id: 'a5', label: 'A5 手账本', detail: '148 × 210 mm', width: 620, height: 877 },
  letter: { id: 'letter', label: 'Letter 信纸', detail: '216 × 279 mm', width: 816, height: 1056 },
  square: { id: 'square', label: '方形卡片', detail: '1 : 1 社交分享', width: 840, height: 840 },
  note: { id: 'note', label: '长图文便签', detail: '9 : 16 竖屏阅读', width: 720, height: 1280 },
};

export function getPaperSize(
  sizeId: PaperSizeId,
  orientation: PaperOrientation
): { width: number; height: number } {
  const base = PAPER_DIMENSIONS[sizeId] ?? PAPER_DIMENSIONS.a4;
  if (orientation === 'landscape' && sizeId !== 'square') {
    return { width: base.height, height: base.width };
  }
  return { width: base.width, height: base.height };
}

export function isWideChar(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (
    (code >= 0x4e00 && code <= 0x9fff) || // CJK Unified
    (code >= 0x3400 && code <= 0x4dbf) || // CJK Ext A
    (code >= 0x3000 && code <= 0x303f) || // CJK Symbols & Punctuation
    (code >= 0xff00 && code <= 0xffef) || // Fullwidth forms
    (code >= 0x3040 && code <= 0x30ff) || // Hiragana/Katakana
    (code >= 0xac00 && code <= 0xd7af) // Hangul
  );
}

export function estimateCharAdvance(
  char: string,
  fontSize: number,
  aspectRatio: number
): number {
  if (char === '\t') return fontSize * 2;
  if (char === ' ') return fontSize * 0.34;
  if (isWideChar(char)) {
    if ('，。、；：！？'.includes(char)) return fontSize * 0.72 * aspectRatio;
    return fontSize * 0.96 * aspectRatio;
  }
  if ('ilI1|.,!:\';`'.includes(char)) return fontSize * 0.32 * aspectRatio;
  if ('mwMW'.includes(char)) return fontSize * 0.82 * aspectRatio;
  if (/[A-Z]/.test(char)) return fontSize * 0.62 * aspectRatio;
  return fontSize * 0.52 * aspectRatio;
}

export interface LayoutLine {
  text: string;
  lineIndex: number; // 0-based within page
  globalLineIndex: number;
  width: number;
  paragraphEnd: boolean;
}

export interface LayoutPage {
  pageIndex: number;
  lines: LayoutLine[];
}

export interface LayoutOptions {
  text: string;
  maxWidth: number;
  maxHeight: number;
  typography: Pick<TypographyConfig, 'fontSize' | 'letterSpacing' | 'lineHeight'>;
  aspectRatio?: number;
  measureChar?: (char: string) => number;
}

export function layoutTextIntoPages(options: LayoutOptions): LayoutPage[] {
  const { text, typography } = options;
  const aspectRatio = options.aspectRatio ?? 1;
  const maxWidth = Math.max(80, options.maxWidth);
  const lineStep = Math.max(14, typography.fontSize * typography.lineHeight);
  const maxLinesPerPage = Math.max(1, Math.floor((Math.max(lineStep, options.maxHeight) + typography.fontSize * 0.2) / lineStep));

  const measure = (ch: string) =>
    options.measureChar
      ? options.measureChar(ch)
      : estimateCharAdvance(ch, typography.fontSize, aspectRatio);

  const normalized = text.replace(/\r\n/g, '\n');
  const paragraphs = normalized.split('\n');
  const allLines: { text: string; width: number; paragraphEnd: boolean }[] = [];

  for (const para of paragraphs) {
    if (para.length === 0) {
      allLines.push({ text: '', width: 0, paragraphEnd: true });
      continue;
    }

    let current = '';
    let currentWidth = 0;

    // Split carefully into chars via spread so surrogate pairs stay intact
    const chars = Array.from(para);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const chW = measure(ch);
      const nextWidth = current.length === 0 ? chW : currentWidth + typography.letterSpacing + chW;

      if (current.length > 0 && nextWidth > maxWidth) {
        const isNoStartPunct = '，。、；：！？）》】”’…,.!?;:)]}'.includes(ch);
        if (isNoStartPunct && nextWidth <= maxWidth + typography.fontSize * 1.15) {
          current += ch;
          currentWidth = nextWidth;
          allLines.push({ text: current, width: currentWidth, paragraphEnd: false });
          current = '';
          currentWidth = 0;
          continue;
        }
        if (isNoStartPunct && current.length >= 2) {
          const curChars = Array.from(current);
          const pulled = curChars.pop()!;
          const trimmedLine = curChars.join('');
          const pulledW = measure(pulled);
          allLines.push({
            text: trimmedLine,
            width: Math.max(0, currentWidth - pulledW - typography.letterSpacing),
            paragraphEnd: false,
          });
          current = pulled + ch;
          currentWidth = pulledW + typography.letterSpacing + chW;
          continue;
        }
        allLines.push({ text: current, width: currentWidth, paragraphEnd: false });
        current = ch === ' ' ? '' : ch;
        currentWidth = ch === ' ' ? 0 : chW;
      } else {
        current += ch;
        currentWidth = nextWidth;
      }
    }

    if (current.length > 0 || para.length === 0) {
      allLines.push({ text: current, width: currentWidth, paragraphEnd: true });
    }
  }

  if (allLines.length === 0) {
    return [{ pageIndex: 0, lines: [] }];
  }

  const pages: LayoutPage[] = [];
  for (let i = 0; i < allLines.length; i += maxLinesPerPage) {
    const slice = allLines.slice(i, i + maxLinesPerPage);
    pages.push({
      pageIndex: pages.length,
      lines: slice.map((item, idx) => ({
        ...item,
        lineIndex: idx,
        globalLineIndex: i + idx,
      })),
    });
  }

  return pages;
}

export function countReadableStats(text: string): {
  chars: number;
  nonSpace: number;
  cjk: number;
  latinWords: number;
  paragraphs: number;
} {
  const chars = Array.from(text).length;
  let nonSpace = 0;
  let cjk = 0;
  for (const ch of text) {
    if (!/\s/.test(ch)) nonSpace++;
    if (isWideChar(ch) && !'，。、；：！？（）《》【】“”‘’'.includes(ch)) cjk++;
  }
  const latinMatches = text.match(/[A-Za-z0-9]+/g);
  const latinWords = latinMatches ? latinMatches.length : 0;
  const paragraphs = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean).length;

  return { chars, nonSpace, cjk, latinWords, paragraphs };
}
