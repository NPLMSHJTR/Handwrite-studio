import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGlyphJitter, hashString, mulberry32 } from './prng';
import { countReadableStats, getPaperSize, isWideChar, layoutTextIntoPages } from './layoutEngine';
import {
  analyzeFontCoverage,
  computeCharDelta,
  detectTextConflict,
  resolveConflictText,
} from './coverage';
import { createHistory, pushHistory, redoHistory, undoHistory } from './history';
import { buildFontBinary, generateFontFaceCss, wrapSfntToWoff } from './fontExporter';
import type { HandwritingFont } from '../types';
import { getSeededCustomGlyphSubset } from './vectorGlyphs';

const mockFont: HandwritingFont = {
  id: 'custom-test',
  name: '测试手写体',
  englishName: 'TestScript',
  category: '钢笔字',
  description: '单元测试字体',
  cssFamily: 'sans-serif',
  isCustom: true,
  isFavorite: false,
  baseWeight: 400,
  defaultParams: {
    slant: 4,
    strokeWeight: 1.1,
    randomness: 35,
    letterSpacing: 1,
    lineHeight: 1.8,
    aspectRatio: 1,
    baselineWave: 25,
    connectStrength: 10,
  },
  sampleLine: 'Hello 世界',
  glyphs: getSeededCustomGlyphSubset(),
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  trainingStatus: 'ready',
};

test('PRNG and glyph jitter are strictly deterministic', () => {
  const a = mulberry32(hashString('HandWrite'));
  const b = mulberry32(hashString('HandWrite'));
  assert.equal(a(), b());
  assert.equal(a(), b());

  const j1 = computeGlyphJitter({
    seed: 42,
    lineIndex: 1,
    charIndex: 3,
    fontSize: 28,
    randomness: 50,
    baselineWave: 30,
    aspectRatio: 1,
  });
  const j2 = computeGlyphJitter({
    seed: 42,
    lineIndex: 1,
    charIndex: 3,
    fontSize: 28,
    randomness: 50,
    baselineWave: 30,
    aspectRatio: 1,
  });
  assert.deepEqual(j1, j2);
  assert.ok(j1.opacityFactor <= 1 && j1.opacityFactor >= 0.72);
});

test('layoutTextIntoPages wraps CJK/Latin cleanly and paginates overflow', () => {
  assert.equal(isWideChar('字'), true);
  assert.equal(isWideChar('A'), false);

  const portrait = getPaperSize('a4', 'portrait');
  const landscape = getPaperSize('a4', 'landscape');
  assert.equal(portrait.width, landscape.height);

  const longText = Array.from({ length: 18 }, (_, i) => `第${i + 1}行：手写字体排版测试内容。`).join('\n');
  const pages = layoutTextIntoPages({
    text: longText,
    maxWidth: 400,
    maxHeight: 260,
    typography: { fontSize: 24, letterSpacing: 1, lineHeight: 2 },
  });
  assert.ok(pages.length >= 3, `Expected >= 3 pages, got ${pages.length}`);
  for (const p of pages) {
    for (const line of p.lines) {
      assert.ok(!/^[，。、；：！？]/.test(line.text), `Orphan leading punctuation in line: ${line.text}`);
    }
  }

  const stats = countReadableStats('你好世界 Hello 2026\n第二段');
  assert.equal(stats.cjk, 7);
  assert.equal(stats.latinWords, 2);
  assert.equal(stats.paragraphs, 2);
});

test('coverage analyzer tracks drawn glyphs and readiness warnings', () => {
  const empty = analyzeFontCoverage({});
  assert.equal(empty.totalCompleted, 0);
  assert.equal(empty.overallPercent, 0);
  assert.equal(empty.readinessLabel, '待采集样本');
  assert.ok(empty.warnings.length >= 4);

  const seeded = analyzeFontCoverage(getSeededCustomGlyphSubset());
  assert.ok(seeded.totalCompleted >= 10);
  assert.notEqual(seeded.readinessLabel, '待采集样本');
});

test('conflict detection and merge strategies behave accurately', () => {
  assert.equal(detectTextConflict('base', 'base', 'remote'), false);
  assert.equal(detectTextConflict('base', 'local', 'remote'), true);
  assert.equal(resolveConflictText('A', 'B', 'local'), 'A');
  assert.equal(resolveConflictText('A', 'B', 'remote'), 'B');
  assert.equal(resolveConflictText('A', 'B', 'merge'), 'A\n\nB');
  assert.equal(computeCharDelta('你好', '你好世界'), 2);
});

test('undo/redo history stack preserves bounds and clears redo on push', () => {
  let h = createHistory('v1', 3);
  h = pushHistory(h, 'v2');
  h = pushHistory(h, 'v3');
  h = pushHistory(h, 'v4');
  h = pushHistory(h, 'v5');
  assert.equal(h.past.length, 3);
  assert.equal(h.present, 'v5');

  h = undoHistory(h);
  assert.equal(h.present, 'v4');
  h = redoHistory(h);
  assert.equal(h.present, 'v5');

  h = undoHistory(h);
  h = pushHistory(h, 'v4-branch');
  assert.equal(h.future.length, 0);
  assert.equal(h.present, 'v4-branch');
});

test('fontExporter generates valid TTF and WOFF 1.0 binaries plus CSS', () => {
  const ttf = buildFontBinary(mockFont, {
    familyName: 'TestScript',
    styleName: 'Regular',
    designer: 'Tester',
    version: '1.0',
    format: 'ttf',
    includeStarterLatin: true,
  });
  assert.ok(ttf.bytes.length > 500);
  assert.ok(ttf.glyphCount >= 60);

  // SFNT OpenType ('OTTO' = 0x4F54544F) or TrueType (0x00010000) header magic
  const ttfView = new DataView(ttf.bytes.buffer, ttf.bytes.byteOffset, ttf.bytes.byteLength);
  const magic = ttfView.getUint32(0, false);
  assert.ok(magic === 0x4f54544f || magic === 0x00010000, `Unexpected SFNT magic: 0x${magic.toString(16)}`);

  const woff = wrapSfntToWoff(ttf.bytes);
  const woffView = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  // WOFF 1.0 signature 'wOFF' = 0x774F4646
  assert.equal(woffView.getUint32(0, false), 0x774f4646);
  assert.equal(woffView.getUint32(8, false), woff.length);

  const css = generateFontFaceCss('MyScript', 'MyScript', true);
  assert.ok(css.includes("@font-face"));
  assert.ok(css.includes("font-family: 'MyScript'"));
  assert.ok(css.includes("format('woff')"));
});
