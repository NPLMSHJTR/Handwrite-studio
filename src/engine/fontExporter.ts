import opentype from 'opentype.js';
import { deflate } from 'pako';
import type { CustomGlyphMap, GlyphStroke, HandwritingFont } from '../types';
import { isWideChar } from './layoutEngine';
import { getAllBuiltinVectorGlyphs } from './vectorGlyphs';

const UNITS_PER_EM = 1000;
const ASCENDER = 820;
const DESCENDER = -180;
const BASELINE_Y = 0.78;

export interface FontExportOptions {
  familyName: string;
  styleName: string;
  designer: string;
  version: string;
  format: 'ttf' | 'otf' | 'woff';
  includeStarterLatin: boolean;
  strokeWidthOverride?: number;
  slantOverride?: number;
}

export interface FontExportArtifact {
  bytes: Uint8Array;
  glyphCount: number;
  customGlyphCount: number;
  mimeType: string;
  extension: string;
}

function sanitizePostScriptName(input: string): string {
  const ascii = input.replace(/[^A-Za-z0-9]/g, '');
  return ascii.length >= 2 ? ascii.slice(0, 28) : 'HandWriteCustom';
}

/**
 * Expands a single-stroke polyline into a closed polygon outline in OpenType coordinates.
 */
function appendStrokeToPath(
  path: opentype.Path,
  stroke: GlyphStroke,
  boxWidth: number,
  slantDeg: number,
  baseRadius: number
): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  const tanSlant = Math.tan((slantDeg * Math.PI) / 180);
  const toFont = (x: number, y: number) => {
    const fy = (BASELINE_Y - y) * UNITS_PER_EM;
    const fx = x * boxWidth + fy * tanSlant;
    return { x: Math.round(fx), y: Math.round(fy) };
  };

  if (pts.length === 1) {
    const c = toFont(pts[0].x, pts[0].y);
    const r = Math.max(12, baseRadius * stroke.widthFactor * (pts[0].p ?? 1));
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const px = Math.round(c.x + Math.cos(a) * r);
      const py = Math.round(c.y + Math.sin(a) * r);
      if (i === 0) path.moveTo(px, py);
      else path.lineTo(px, py);
    }
    path.closePath();
    return;
  }

  const mapped = pts.map((p) => ({
    ...toFont(p.x, p.y),
    r: Math.max(10, baseRadius * stroke.widthFactor * (p.p ?? 1)),
  }));

  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];

  for (let i = 0; i < mapped.length; i++) {
    const prev = mapped[Math.max(0, i - 1)];
    const next = mapped[Math.min(mapped.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const nx = -dy;
    const ny = dx;
    const r = mapped[i].r;
    left.push({ x: Math.round(mapped[i].x + nx * r), y: Math.round(mapped[i].y + ny * r) });
    right.push({ x: Math.round(mapped[i].x - nx * r), y: Math.round(mapped[i].y - ny * r) });
  }

  path.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i++) {
    path.lineTo(left[i].x, left[i].y);
  }
  for (let i = right.length - 1; i >= 0; i--) {
    path.lineTo(right[i].x, right[i].y);
  }
  path.closePath();
}

export function buildFontBinary(
  font: HandwritingFont,
  options: FontExportOptions
): FontExportArtifact {
  const familyName = sanitizePostScriptName(options.familyName || font.englishName || 'HandWrite');
  const styleName = sanitizePostScriptName(options.styleName || 'Regular');
  const weight = options.strokeWidthOverride ?? font.defaultParams.strokeWeight ?? 1.05;
  const slant = options.slantOverride ?? font.defaultParams.slant ?? 0;
  const baseRadius = 24 * weight;

  const merged: CustomGlyphMap = {};
  if (options.includeStarterLatin) {
    Object.assign(merged, getAllBuiltinVectorGlyphs());
  }
  let customGlyphCount = 0;
  for (const [ch, strokes] of Object.entries(font.glyphs)) {
    if (strokes && strokes.length > 0) {
      merged[ch] = strokes;
      customGlyphCount++;
    }
  }

  const notdefPath = new opentype.Path();
  notdefPath.moveTo(100, 0);
  notdefPath.lineTo(500, 0);
  notdefPath.lineTo(500, 700);
  notdefPath.lineTo(100, 700);
  notdefPath.closePath();

  const glyphs: opentype.Glyph[] = [
    new opentype.Glyph({
      name: '.notdef',
      unicode: 0,
      advanceWidth: 600,
      path: notdefPath,
    }),
    new opentype.Glyph({
      name: 'space',
      unicode: 32,
      advanceWidth: 320,
      path: new opentype.Path(),
    }),
  ];

  const entries = Object.entries(merged).sort(
    (a, b) => (a[0].codePointAt(0) ?? 0) - (b[0].codePointAt(0) ?? 0)
  );

  for (const [ch, strokes] of entries) {
    const code = ch.codePointAt(0);
    if (!code || code === 32 || code > 0xffff) continue;
    const wide = isWideChar(ch);
    const boxWidth = wide ? 920 : 620;
    const advanceWidth = wide ? 980 : 620;
    const glyphPath = new opentype.Path();

    for (const stroke of strokes) {
      appendStrokeToPath(glyphPath, stroke, boxWidth, slant, baseRadius);
    }

    const glyphName = code < 127 && /[A-Za-z0-9]/.test(ch) ? ch : `uni${code.toString(16).toUpperCase().padStart(4, '0')}`;
    glyphs.push(
      new opentype.Glyph({
        name: glyphName,
        unicode: code,
        advanceWidth,
        path: glyphPath,
      })
    );
  }

  const otFont = new opentype.Font({
    familyName,
    styleName,
    unitsPerEm: UNITS_PER_EM,
    ascender: ASCENDER,
    descender: DESCENDER,
    designer: options.designer || 'HandWrite Studio',
    version: options.version || '1.0',
    glyphs,
  });

  const sfntBuffer = otFont.toArrayBuffer();
  const sfntBytes = new Uint8Array(sfntBuffer);

  if (options.format === 'woff') {
    const woffBytes = wrapSfntToWoff(sfntBytes);
    return {
      bytes: woffBytes,
      glyphCount: glyphs.length - 1,
      customGlyphCount,
      mimeType: 'font/woff',
      extension: 'woff',
    };
  }

  return {
    bytes: sfntBytes,
    glyphCount: glyphs.length - 1,
    customGlyphCount,
    mimeType: options.format === 'otf' ? 'font/otf' : 'font/ttf',
    extension: options.format,
  };
}

/**
 * Spec-compliant WOFF 1.0 wrapper (https://www.w3.org/TR/WOFF/) around a TrueType/SFNT buffer.
 */
export function wrapSfntToWoff(sfnt: Uint8Array): Uint8Array {
  const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const flavor = view.getUint32(0, false);
  const numTables = view.getUint16(4, false);

  interface TableEntry {
    tag: number;
    checkSum: number;
    origLength: number;
    data: Uint8Array;
    compLength: number;
  }

  const tables: TableEntry[] = [];
  let totalSfntSize = 12 + numTables * 16;

  for (let i = 0; i < numTables; i++) {
    const recordOffset = 12 + i * 16;
    const tag = view.getUint32(recordOffset, false);
    const checkSum = view.getUint32(recordOffset + 4, false);
    const offset = view.getUint32(recordOffset + 8, false);
    const length = view.getUint32(recordOffset + 12, false);
    const raw = sfnt.subarray(offset, offset + length);
    const compressed = deflate(raw);
    const useCompressed = compressed.length < raw.length;
    const data = useCompressed ? compressed : raw;

    tables.push({
      tag,
      checkSum,
      origLength: length,
      data,
      compLength: data.length,
    });
    totalSfntSize += (length + 3) & ~3;
  }

  const headerSize = 44;
  const dirSize = numTables * 20;
  let dataOffset = headerSize + dirSize;
  const totalWoffSize = tables.reduce((acc, t) => acc + ((t.compLength + 3) & ~3), dataOffset);

  const out = new Uint8Array(totalWoffSize);
  const outView = new DataView(out.buffer);

  // WOFF Header
  outView.setUint32(0, 0x774f4646, false); // 'wOFF'
  outView.setUint32(4, flavor, false);
  outView.setUint32(8, totalWoffSize, false);
  outView.setUint16(12, numTables, false);
  outView.setUint16(14, 0, false); // reserved
  outView.setUint32(16, totalSfntSize, false);
  outView.setUint16(20, 1, false); // majorVersion
  outView.setUint16(22, 0, false); // minorVersion
  outView.setUint32(24, 0, false); // metaOffset
  outView.setUint32(28, 0, false); // metaLength
  outView.setUint32(32, 0, false); // metaOrigLength
  outView.setUint32(36, 0, false); // privOffset
  outView.setUint32(40, 0, false); // privLength

  for (let i = 0; i < tables.length; i++) {
    const t = tables[i];
    const dirPos = headerSize + i * 20;
    outView.setUint32(dirPos, t.tag, false);
    outView.setUint32(dirPos + 4, dataOffset, false);
    outView.setUint32(dirPos + 8, t.compLength, false);
    outView.setUint32(dirPos + 12, t.origLength, false);
    outView.setUint32(dirPos + 16, t.checkSum, false);

    out.set(t.data, dataOffset);
    dataOffset += (t.compLength + 3) & ~3;
  }

  return out;
}

export function generateFontFaceCss(
  familyName: string,
  fileBaseName: string,
  includeWoff2Hint = false
): string {
  const safeFamily = familyName.trim() || 'HandWriteCustom';
  const safeFile = sanitizePostScriptName(fileBaseName || safeFamily).toLowerCase();
  const lines = [
    `/* HandWrite Studio 网页字体引入配置 */`,
    `@font-face {`,
    `  font-family: '${safeFamily}';`,
    includeWoff2Hint
      ? `  src: url('./fonts/${safeFile}.woff2') format('woff2'),`
      : `  src: url('./fonts/${safeFile}.woff') format('woff'),`,
    ...(includeWoff2Hint ? [`       url('./fonts/${safeFile}.woff') format('woff'),`] : []),
    `       url('./fonts/${safeFile}.ttf') format('truetype');`,
    `  font-weight: 400;`,
    `  font-style: normal;`,
    `  font-display: swap;`,
    `}`,
    ``,
    `.handwrite-text {`,
    `  font-family: '${safeFamily}', 'Long Cang', 'KaiTi', cursive, sans-serif;`,
    `  line-height: 1.85;`,
    `}`,
  ];
  return lines.join('\n');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
