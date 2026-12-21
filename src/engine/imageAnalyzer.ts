import type { FontCategory, SampleAnalysisResult, SampleBoundingBox } from '../types';
import { clamp } from './prng';
import { drawNormalizedGlyphStrokes } from './handwritingRenderer';
import { getBuiltinVectorGlyph } from './vectorGlyphs';

/**
 * Real client-side Canvas image analyzer for uploaded handwriting sample sheets.
 * Computes ink density, connected-component bounding boxes, slant angle estimate,
 * approximate stroke thickness, and baseline regularity.
 */
export function analyzeHandwritingImageElement(
  img: HTMLImageElement | HTMLCanvasElement,
  fileName: string
): SampleAnalysisResult {
  const maxDim = 480;
  const srcW = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const srcH = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const ratio = Math.min(1, maxDim / Math.max(srcW, srcH, 1));
  const w = Math.max(64, Math.round(srcW * ratio));
  const h = Math.max(64, Math.round(srcH * ratio));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d');
  if (!ctx) {
    throw new Error('无法初始化图像分析画布');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h).data;
  const total = w * h;
  const lum = new Uint8Array(total);
  let sumLum = 0;

  for (let i = 0; i < total; i++) {
    const r = imageData[i * 4];
    const g = imageData[i * 4 + 1];
    const b = imageData[i * 4 + 2];
    const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    lum[i] = y;
    sumLum += y;
  }

  const meanLum = sumLum / total;
  const threshold = clamp(Math.round(meanLum - 38), 65, 195);

  const mask = new Uint8Array(total);
  let inkPixels = 0;
  let boundaryPixels = 0;
  const inkCoords: number[] = [];

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (lum[idx] < threshold) {
        mask[idx] = 1;
        inkPixels++;
        if (inkCoords.length < 40000) {
          inkCoords.push(x, y);
        }
      }
    }
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (mask[idx] === 1) {
        if (
          mask[idx - 1] === 0 ||
          mask[idx + 1] === 0 ||
          mask[idx - w] === 0 ||
          mask[idx + w] === 0
        ) {
          boundaryPixels++;
        }
      }
    }
  }

  // Dilate mask by 2px so multi-stroke characters group into single boxes
  const dilated = new Uint8Array(total);
  const pad = 3;
  for (let y = pad; y < h - pad; y++) {
    for (let x = pad; x < w - pad; x++) {
      if (mask[y * w + x] === 1) {
        for (let dy = -pad; dy <= pad; dy++) {
          const row = (y + dy) * w;
          for (let dx = -pad; dx <= pad; dx++) {
            dilated[row + x + dx] = 1;
          }
        }
      }
    }
  }

  // BFS connected components
  const visited = new Uint8Array(total);
  const boxes: SampleBoundingBox[] = [];
  const queue = new Int32Array(total);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (dilated[start] === 0 || visited[start] === 1) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [cur - 1, cur + 1, cur - w, cur + w];
        for (const nb of neighbors) {
          if (nb >= 0 && nb < total && dilated[nb] === 1 && visited[nb] === 0) {
            const nx = nb % w;
            if (Math.abs(nx - cx) <= 1) {
              visited[nb] = 1;
              queue[tail++] = nb;
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (count > 45 && bw >= 9 && bh >= 9 && bw < w * 0.45 && bh < h * 0.45) {
        boxes.push({
          x: minX / w,
          y: minY / h,
          w: bw / w,
          h: bh / h,
        });
      }
    }
  }

  // Estimate slant angle via vertical projection variance across candidate shear angles
  let bestAngle = 0;
  let bestScore = -1;
  if (inkCoords.length > 80) {
    const bins = new Int32Array(w + 160);
    for (let angle = -12; angle <= 18; angle += 2) {
      bins.fill(0);
      const tanA = Math.tan((angle * Math.PI) / 180);
      for (let i = 0; i < inkCoords.length; i += 2) {
        const sx = Math.round(inkCoords[i] + (h * 0.5 - inkCoords[i + 1]) * tanA) + 80;
        if (sx >= 0 && sx < bins.length) bins[sx]++;
      }
      let energy = 0;
      for (let i = 0; i < bins.length; i++) {
        energy += bins[i] * bins[i];
      }
      if (energy > bestScore) {
        bestScore = energy;
        bestAngle = angle;
      }
    }
  }

  const inkDensity = Number(((inkPixels / total) * 100).toFixed(1));
  const avgStrokePx = boundaryPixels > 0 ? (2 * inkPixels) / boundaryPixels : 2;
  const estimatedWeight = Number(clamp(avgStrokePx / 2.9, 0.72, 1.85).toFixed(2));

  // Estimate baseline regularity from detected boxes grouped roughly into rows
  let baselineRegularity = 84;
  if (boxes.length >= 4) {
    const sorted = [...boxes].sort((a, b) => a.y - b.y);
    const bottoms: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      if (Math.abs(sorted[i].y - sorted[i - 1].y) < 0.08) {
        bottoms.push(Math.abs((sorted[i].y + sorted[i].h) - (sorted[i - 1].y + sorted[i - 1].h)));
      }
    }
    if (bottoms.length > 0) {
      const avgDiff = bottoms.reduce((a, b) => a + b, 0) / bottoms.length;
      baselineRegularity = Math.round(clamp(100 - avgDiff * 1100, 48, 97));
    }
  }

  const estimatedRandomness = Math.round(clamp(100 - baselineRegularity + Math.abs(bestAngle) * 1.4, 18, 82));

  let suggestedCategory: FontCategory = '日常随笔';
  if (bestAngle >= 10) suggestedCategory = '潦草速记';
  else if (estimatedWeight >= 1.38) suggestedCategory = '圆润可爱';
  else if (baselineRegularity >= 88 && estimatedWeight <= 1.05) suggestedCategory = '钢笔字';
  else if (baselineRegularity >= 80) suggestedCategory = '学生笔记';
  else suggestedCategory = '书信风格';

  const summary =
    boxes.length === 0
      ? '未在图片中检测到明显字迹，请上传背景更干净、笔迹对比度更高的手写样本。'
      : `识别到 ${boxes.length} 个独立字形区域，主倾斜角约 ${bestAngle}°，笔迹粗细系数 ${estimatedWeight}，基线规整度 ${baselineRegularity}%。建议以「${suggestedCategory}」为基础模型继续训练。`;

  return {
    fileName,
    width: srcW,
    height: srcH,
    detectedGlyphs: boxes.length,
    inkDensity,
    estimatedSlant: bestAngle,
    estimatedWeight,
    estimatedRandomness,
    baselineRegularity,
    suggestedCategory,
    summary,
    boxes: boxes.slice(0, 64),
    previewDataUrl: work.toDataURL('image/png'),
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Generates a realistic high-contrast sample handwriting scan canvas so users
 * can test the image analyzer immediately without preparing a local file.
 */
export function createDemoSampleScanCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 420;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#F7F6F2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Faint scanning grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  for (let y = 76; y < 380; y += 84) {
    ctx.beginPath();
    ctx.moveTo(44, y);
    ctx.lineTo(716, y);
    ctx.stroke();
  }

  const rows = [
    '一二三十人大中日山',
    '上下个木手文心ABC',
    'HandWrite 2026',
  ];

  rows.forEach((row, rIdx) => {
    const chars = Array.from(row);
    let x = 58;
    const y = 30 + rIdx * 112;
    chars.forEach((ch, cIdx) => {
      if (ch === ' ') {
        x += 26;
        return;
      }
      const jitterY = Math.sin(cIdx * 1.9 + rIdx) * 4.5;
      const strokes = getBuiltinVectorGlyph(ch);
      if (strokes) {
        ctx.save();
        ctx.translate(x + 26, y + 36 + jitterY);
        ctx.transform(1, 0, -0.1, 1, 0, 0);
        drawNormalizedGlyphStrokes(ctx, strokes, -24, -30, 50, 56, '#1B2432', 3.4);
        ctx.restore();
        x += ch.charCodeAt(0) > 127 ? 68 : 50;
      } else {
        ctx.save();
        ctx.fillStyle = '#1B2432';
        ctx.font = 'italic 44px "Kalam", Georgia, serif';
        ctx.fillText(ch, x, y + 54 + jitterY);
        ctx.restore();
        x += 44;
      }
    });
  });

  return canvas;
}
