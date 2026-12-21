import type {
  BackgroundImageConfig,
  GlyphStroke,
  HandwritingFont,
  PaperTemplateId,
  ProjectDocument,
} from '../types';
import {
  getPaperSize,
  isWideChar,
  layoutTextIntoPages,
  type LayoutPage,
} from './layoutEngine';
import { clamp, computeGlyphJitter, mulberry32 } from './prng';

export interface RenderPageOptions {
  project: ProjectDocument;
  font: HandwritingFont;
  pageIndex: number;
  scale?: number;
  transparentBg?: boolean;
  showGuides?: boolean;
  bgImageElement?: HTMLImageElement | null;
  vintageImageElement?: HTMLImageElement | null;
  selectedBlockId?: string | null;
}

export function getEffectiveMargins(project: ProjectDocument): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  let left = project.typography.marginX;
  const right = project.typography.marginX;
  let top = project.typography.marginY;
  let bottom = project.typography.marginY;

  if (project.templateId === 'notebook') {
    left = Math.max(left, 92);
    top = Math.max(top, 84);
  } else if (project.templateId === 'cornell') {
    left = Math.max(left, 198);
    top = Math.max(top, 96);
    bottom = Math.max(bottom, 136);
  } else if (project.templateId === 'letter') {
    left = Math.max(left, 72);
    top = Math.max(top, 96);
  } else if (project.templateId === 'lined') {
    left = Math.max(left, 68);
  }

  return { left, right, top, bottom };
}

export function computeProjectPages(project: ProjectDocument, font: HandwritingFont): LayoutPage[] {
  const { width, height } = getPaperSize(project.paperSize, project.orientation);
  const margins = getEffectiveMargins(project);
  return layoutTextIntoPages({
    text: project.text,
    maxWidth: width - margins.left - margins.right,
    maxHeight: height - margins.top - margins.bottom,
    typography: project.typography,
    aspectRatio: font.defaultParams.aspectRatio,
  });
}

function drawCustomBackgroundImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cfg: BackgroundImageConfig,
  width: number,
  height: number
): void {
  if (!img.complete || img.naturalWidth === 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(cfg.opacity, 0, 100) / 100;

  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  let drawW = width;
  let drawH = height;

  if (cfg.fit === 'cover') {
    const ratio = Math.max(width / iw, height / ih);
    drawW = iw * ratio;
    drawH = ih * ratio;
  } else if (cfg.fit === 'contain') {
    const ratio = Math.min(width / iw, height / ih);
    drawW = iw * ratio;
    drawH = ih * ratio;
  } else if (cfg.fit === 'center') {
    drawW = iw;
    drawH = ih;
  }

  const scaleFactor = clamp(cfg.scale, 30, 250) / 100;
  drawW *= scaleFactor;
  drawH *= scaleFactor;

  const dx = (width - drawW) / 2 + (cfg.offsetX / 100) * width;
  const dy = (height - drawH) / 2 + (cfg.offsetY / 100) * height;

  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

export function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  templateId: PaperTemplateId,
  width: number,
  height: number,
  paperTint: string,
  lineStep: number,
  topMargin: number,
  vintageImage?: HTMLImageElement | null,
  customBg?: BackgroundImageConfig,
  customBgImg?: HTMLImageElement | null
): void {
  ctx.save();

  // Base fill
  const baseFill =
    templateId === 'vintage'
      ? '#EFECE4'
      : templateId === 'notebook'
      ? '#FBFBFA'
      : templateId === 'letter'
      ? '#FCFDFD'
      : paperTint || '#FFFFFF';
  ctx.fillStyle = baseFill;
  ctx.fillRect(0, 0, width, height);

  if (templateId === 'vintage') {
    if (vintageImage && vintageImage.complete && vintageImage.naturalWidth > 0) {
      ctx.globalAlpha = 0.85;
      // Crop slightly inside deckled scan border for crisp full-bleed sheet
      const sx = vintageImage.naturalWidth * 0.08;
      const sy = vintageImage.naturalHeight * 0.08;
      const sw = vintageImage.naturalWidth * 0.84;
      const sh = vintageImage.naturalHeight * 0.84;
      ctx.drawImage(vintageImage, sx, sy, sw, sh, 0, 0, width, height);
      ctx.globalAlpha = 1;
    } else {
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        width * 0.15,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, '#F5F2EA');
      grad.addColorStop(1, '#E1DBD0');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
    // Delicate inner border
    ctx.strokeStyle = 'rgba(92, 80, 62, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(28, 28, width - 56, height - 56);
    ctx.strokeStyle = 'rgba(92, 80, 62, 0.1)';
    ctx.strokeRect(34, 34, width - 68, height - 68);
  }

  if (templateId === 'blank') {
    // Subtle micro-grain speckles for authentic stationery feel
    const rng = mulberry32(4049);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.018)';
    for (let i = 0; i < 240; i++) {
      ctx.fillRect(rng() * width, rng() * height, 1.2, 1.2);
    }
  }

  if (templateId === 'lined') {
    const step = Math.max(28, lineStep);
    ctx.strokeStyle = 'rgba(100, 128, 168, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = topMargin + step * 0.78; y < height - 42; y += step) {
      ctx.moveTo(42, Math.round(y) + 0.5);
      ctx.lineTo(width - 42, Math.round(y) + 0.5);
    }
    ctx.stroke();

    // Vertical left margin rule
    ctx.strokeStyle = 'rgba(204, 102, 102, 0.28)';
    ctx.beginPath();
    ctx.moveTo(56.5, 36);
    ctx.lineTo(56.5, height - 36);
    ctx.stroke();
  }

  if (templateId === 'grid') {
    const cell = 26;
    ctx.lineWidth = 1;
    for (let x = cell; x < width; x += cell) {
      const major = Math.round(x / cell) % 5 === 0;
      ctx.strokeStyle = major ? 'rgba(71, 85, 105, 0.18)' : 'rgba(71, 85, 105, 0.08)';
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = cell; y < height; y += cell) {
      const major = Math.round(y / cell) % 5 === 0;
      ctx.strokeStyle = major ? 'rgba(71, 85, 105, 0.18)' : 'rgba(71, 85, 105, 0.08)';
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
  }

  if (templateId === 'notebook') {
    // Left binding band
    ctx.fillStyle = 'rgba(15, 23, 42, 0.025)';
    ctx.fillRect(0, 0, 62, height);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.1)';
    ctx.beginPath();
    ctx.moveTo(62.5, 0);
    ctx.lineTo(62.5, height);
    ctx.stroke();

    // Spiral punch holes
    for (let y = 52; y < height - 36; y += 54) {
      ctx.fillStyle = '#DCE1E8';
      ctx.beginPath();
      ctx.arc(31, y, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Subtle wire ring shadow
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(24, y);
      ctx.stroke();
    }

    // Header date line
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(86, 54.5);
    ctx.lineTo(width - 48, 54.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(71, 85, 105, 0.45)';
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillText('DATE', width - 160, 48);
    ctx.fillText('NO.', width - 82, 48);

    // Horizontal ruled lines
    const step = Math.max(28, lineStep);
    ctx.strokeStyle = 'rgba(100, 128, 168, 0.2)';
    ctx.beginPath();
    for (let y = Math.max(topMargin, 84) + step * 0.78; y < height - 40; y += step) {
      ctx.moveTo(82, Math.round(y) + 0.5);
      ctx.lineTo(width - 44, Math.round(y) + 0.5);
    }
    ctx.stroke();
  }

  if (templateId === 'letter') {
    // Double refined editorial frame
    ctx.strokeStyle = 'rgba(0, 102, 204, 0.28)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(32, 32, width - 64, height - 64);
    ctx.strokeStyle = 'rgba(0, 102, 204, 0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(40, 40, width - 80, height - 80);

    // Minimalist corner ticks
    ctx.strokeStyle = 'rgba(0, 102, 204, 0.42)';
    ctx.lineWidth = 1.5;
    const c = 14;
    const corners: [number, number, number, number][] = [
      [32, 32, 1, 1],
      [width - 32, 32, -1, 1],
      [32, height - 32, 1, -1],
      [width - 32, height - 32, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * c, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * c);
      ctx.stroke();
    }

    // Soft dashed writing guides
    const step = Math.max(30, lineStep);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    for (let y = Math.max(topMargin, 96) + step * 0.78; y < height - 64; y += step) {
      ctx.moveTo(64, Math.round(y) + 0.5);
      ctx.lineTo(width - 64, Math.round(y) + 0.5);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (templateId === 'cornell') {
    const cueX = 180;
    const headerY = 78;
    const summaryY = height - 122;

    ctx.strokeStyle = 'rgba(30, 58, 138, 0.28)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(36, headerY + 0.5);
    ctx.lineTo(width - 36, headerY + 0.5);
    ctx.moveTo(cueX + 0.5, headerY);
    ctx.lineTo(cueX + 0.5, summaryY);
    ctx.moveTo(36, summaryY + 0.5);
    ctx.lineTo(width - 36, summaryY + 0.5);
    ctx.stroke();

    ctx.fillStyle = 'rgba(71, 85, 105, 0.55)';
    ctx.font = '11px "Noto Sans SC", sans-serif';
    ctx.fillText('主题 / 日期', 42, headerY - 12);
    ctx.fillText('线索与关键词', 42, headerY + 22);
    ctx.fillText('核心摘要', 42, summaryY + 22);

    const step = Math.max(28, lineStep);
    ctx.strokeStyle = 'rgba(100, 128, 168, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = Math.max(topMargin, 96) + step * 0.78; y < summaryY - 12; y += step) {
      ctx.moveTo(cueX + 12, Math.round(y) + 0.5);
      ctx.lineTo(width - 36, Math.round(y) + 0.5);
    }
    ctx.stroke();
  }

  if (templateId === 'composition') {
    const boxSize = Math.max(30, Math.min(44, Math.round(lineStep * 0.74)));
    const rowGap = 10;
    const cols = Math.floor((width - 88) / boxSize);
    const startX = Math.round((width - cols * boxSize) / 2);
    const rows = Math.floor((height - 110) / (boxSize + rowGap));
    const startY = 56;

    ctx.strokeStyle = 'rgba(42, 118, 86, 0.34)';
    ctx.lineWidth = 1;
    for (let r = 0; r < rows; r++) {
      const y = startY + r * (boxSize + rowGap);
      ctx.strokeRect(startX + 0.5, y + 0.5, cols * boxSize, boxSize);
      for (let c = 1; c < cols; c++) {
        ctx.beginPath();
        ctx.moveTo(startX + c * boxSize + 0.5, y);
        ctx.lineTo(startX + c * boxSize + 0.5, y + boxSize);
        ctx.stroke();
      }
    }
  }

  if (customBg && customBgImg && (templateId === 'custom' || customBg.dataUrl)) {
    drawCustomBackgroundImage(ctx, customBgImg, customBg, width, height);
  }

  ctx.restore();
}

export function drawNormalizedGlyphStrokes(
  ctx: CanvasRenderingContext2D,
  strokes: GlyphStroke[],
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  color: string,
  baseStrokePx: number
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of strokes) {
    const pts = stroke.points;
    if (pts.length === 0) continue;
    if (pts.length === 1) {
      const p = pts[0];
      const r = Math.max(0.8, baseStrokePx * 0.55 * stroke.widthFactor * (p.p ?? 1));
      ctx.beginPath();
      ctx.arc(boxX + p.x * boxW, boxY + p.y * boxH, r, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const avgP = ((prev.p ?? 1) + (curr.p ?? 1)) * 0.5;
      ctx.lineWidth = Math.max(0.9, baseStrokePx * stroke.widthFactor * avgP);
      ctx.beginPath();
      ctx.moveTo(boxX + prev.x * boxW, boxY + prev.y * boxH);
      if (i < pts.length - 1) {
        const next = pts[i + 1];
        const midX = (curr.x + next.x) * 0.5;
        const midY = (curr.y + next.y) * 0.5;
        ctx.quadraticCurveTo(boxX + curr.x * boxW, boxY + curr.y * boxH, boxX + midX * boxW, boxY + midY * boxH);
      } else {
        ctx.lineTo(boxX + curr.x * boxW, boxY + curr.y * boxH);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHandwrittenLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  startX: number,
  baselineY: number,
  globalLineIndex: number,
  font: HandwritingFont,
  opts: {
    seed: number;
    fontSize: number;
    letterSpacing: number;
    slant: number;
    strokeWeight: number;
    inkColor: string;
    inkOpacity: number;
    randomness: number;
  }
): void {
  const chars = Array.from(text);
  const tanSlant = -Math.tan((opts.slant * Math.PI) / 180);
  const baseAlpha = clamp(opts.inkOpacity, 10, 100) / 100;
  const connectStrength = (font.defaultParams.connectStrength ?? 0) / 100;
  const randomnessRatio = clamp(opts.randomness, 0, 100) / 100;

  let cursorX = startX;
  let prevEndX: number | null = null;
  let prevEndY: number | null = null;

  ctx.font = `${font.baseWeight} ${opts.fontSize}px ${font.cssFamily}`;
  ctx.textBaseline = 'alphabetic';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === ' ') {
      cursorX += opts.fontSize * 0.34 + opts.letterSpacing;
      prevEndX = null;
      continue;
    }
    if (ch === '\t') {
      cursorX += opts.fontSize * 2;
      prevEndX = null;
      continue;
    }

    const customStrokes = font.glyphs[ch];
    const wide = isWideChar(ch);
    const measured = customStrokes
      ? wide
        ? opts.fontSize * 0.92
        : opts.fontSize * 0.56
      : ctx.measureText(ch).width || opts.fontSize * (wide ? 0.94 : 0.54);

    const jitter = computeGlyphJitter({
      seed: opts.seed,
      lineIndex: globalLineIndex,
      charIndex: i,
      fontSize: opts.fontSize,
      randomness: opts.randomness,
      baselineWave: font.defaultParams.baselineWave,
      aspectRatio: font.defaultParams.aspectRatio,
    });

    const cx = cursorX + measured * 0.5 + jitter.dx;
    const cy = baselineY + jitter.dy;

    ctx.save();
    ctx.globalAlpha = baseAlpha * jitter.opacityFactor;
    ctx.translate(cx, cy);
    ctx.transform(1, 0, tanSlant, 1, 0, 0);
    ctx.rotate(jitter.rotationRad);
    ctx.scale(jitter.scaleX, jitter.scaleY);

    if (customStrokes && customStrokes.length > 0) {
      const boxW = wide ? opts.fontSize * 0.96 : opts.fontSize * 0.72;
      const boxH = opts.fontSize * 1.04;
      const strokePx = Math.max(1.2, (opts.fontSize / 15) * opts.strokeWeight);
      drawNormalizedGlyphStrokes(
        ctx,
        customStrokes,
        -boxW * 0.5,
        -boxH * 0.78,
        boxW,
        boxH,
        opts.inkColor,
        strokePx
      );
    } else {
      ctx.fillStyle = opts.inkColor;
      ctx.fillText(ch, -measured * 0.5, 0);

      // Subtle stroke thickening / ink absorption weight
      if (opts.strokeWeight > 1.08) {
        ctx.strokeStyle = opts.inkColor;
        ctx.lineWidth = (opts.strokeWeight - 1.0) * (opts.fontSize / 26);
        ctx.lineJoin = 'round';
        ctx.globalAlpha = baseAlpha * jitter.opacityFactor * 0.55;
        ctx.strokeText(ch, -measured * 0.5, 0);
      } else if (opts.strokeWeight < 0.85) {
        ctx.globalAlpha = baseAlpha * jitter.opacityFactor * 0.82;
      }
    }

    ctx.restore();

    // Subtle hairline cursive flick for cursive/rapid styles
    if (
      connectStrength > 0.25 &&
      randomnessRatio > 0.15 &&
      prevEndX !== null &&
      prevEndY !== null &&
      !/[，。、；：！？.,!?;:]/.test(ch) &&
      (i + globalLineIndex) % 3 === 1
    ) {
      ctx.save();
      ctx.strokeStyle = opts.inkColor;
      ctx.globalAlpha = baseAlpha * 0.16 * connectStrength;
      ctx.lineWidth = Math.max(0.55, opts.fontSize * 0.028 * opts.strokeWeight);
      ctx.beginPath();
      ctx.moveTo(prevEndX, prevEndY - opts.fontSize * 0.22);
      ctx.quadraticCurveTo(
        (prevEndX + cx) * 0.5,
        cy - opts.fontSize * 0.08,
        cursorX + opts.fontSize * 0.08,
        cy - opts.fontSize * 0.3
      );
      ctx.stroke();
      ctx.restore();
    }

    prevEndX = cursorX + measured * jitter.scaleX * 0.88;
    prevEndY = cy;
    cursorX += measured * font.defaultParams.aspectRatio + opts.letterSpacing + jitter.dx * 0.25;
  }
}

export function renderProjectPage(
  canvas: HTMLCanvasElement,
  options: RenderPageOptions
): { totalPages: number; width: number; height: number } {
  const { project, font, pageIndex, scale = 1 } = options;
  const { width, height } = getPaperSize(project.paperSize, project.orientation);
  const pixelRatio = Math.max(1, scale);

  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);

  const ctx = canvas.getContext('2d');
  if (!ctx) return { totalPages: 1, width, height };

  ctx.save();
  ctx.scale(pixelRatio, pixelRatio);
  ctx.clearRect(0, 0, width, height);

  const margins = getEffectiveMargins(project);
  const lineStep = project.typography.fontSize * project.typography.lineHeight;

  if (!options.transparentBg) {
    drawPaperBackground(
      ctx,
      project.templateId,
      width,
      height,
      project.paperTint,
      lineStep,
      margins.top,
      options.vintageImageElement,
      project.backgroundImage,
      options.bgImageElement
    );
  }

  // Optional margin guides (never included when showGuides is false / exporting)
  if (options.showGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 102, 204, 0.22)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeRect(
      margins.left,
      margins.top,
      width - margins.left - margins.right,
      height - margins.top - margins.bottom
    );
    ctx.restore();
  }

  const contentWidth = width - margins.left - margins.right;
  const contentHeight = height - margins.top - margins.bottom;

  ctx.font = `${font.baseWeight} ${project.typography.fontSize}px ${font.cssFamily}`;
  const pages = layoutTextIntoPages({
    text: project.text,
    maxWidth: contentWidth,
    maxHeight: contentHeight,
    typography: project.typography,
    aspectRatio: font.defaultParams.aspectRatio,
    measureChar: (ch) => {
      if (ch === ' ') return project.typography.fontSize * 0.34;
      if (font.glyphs[ch]) {
        return isWideChar(ch)
          ? project.typography.fontSize * 0.92 * font.defaultParams.aspectRatio
          : project.typography.fontSize * 0.56 * font.defaultParams.aspectRatio;
      }
      return (ctx.measureText(ch).width || project.typography.fontSize * 0.6) * font.defaultParams.aspectRatio;
    },
  });

  const safePageIdx = clamp(pageIndex, 0, Math.max(0, pages.length - 1));
  const currentPage = pages[safePageIdx];

  if (currentPage) {
    for (const line of currentPage.lines) {
      const baselineY = margins.top + line.lineIndex * lineStep + project.typography.fontSize * 0.84;
      let startX = margins.left;
      if (project.typography.align === 'center') {
        startX = margins.left + Math.max(0, (contentWidth - line.width) / 2);
      } else if (project.typography.align === 'right') {
        startX = margins.left + Math.max(0, contentWidth - line.width);
      }

      drawHandwrittenLine(ctx, line.text, startX, baselineY, line.globalLineIndex, font, {
        seed: project.seed,
        fontSize: project.typography.fontSize,
        letterSpacing: project.typography.letterSpacing,
        slant: project.typography.slant,
        strokeWeight: project.typography.strokeWeight,
        inkColor: project.typography.inkColor,
        inkOpacity: project.typography.inkOpacity,
        randomness: project.typography.randomness,
      });
    }
  }

  // Render draggable secondary text blocks (on page 0 for signature/date/caption overlays)
  if (safePageIdx === 0 && project.extraBlocks.length > 0) {
    for (const block of project.extraBlocks) {
      const bx = block.x * width;
      const by = block.y * height;
      const bw = block.width * width;
      const fSize = block.fontSizeOverride ?? Math.max(16, Math.round(project.typography.fontSize * 0.88));
      const color = block.inkColorOverride ?? project.typography.inkColor;
      const blockPages = layoutTextIntoPages({
        text: block.text,
        maxWidth: bw,
        maxHeight: height,
        typography: {
          fontSize: fSize,
          letterSpacing: project.typography.letterSpacing,
          lineHeight: project.typography.lineHeight * 0.92,
        },
        aspectRatio: font.defaultParams.aspectRatio,
      });

      const lines = blockPages[0]?.lines ?? [];
      lines.forEach((line, idx) => {
        drawHandwrittenLine(
          ctx,
          line.text,
          bx,
          by + idx * fSize * project.typography.lineHeight * 0.92 + fSize * 0.84,
          900 + idx,
          font,
          {
            seed: project.seed + 77,
            fontSize: fSize,
            letterSpacing: project.typography.letterSpacing,
            slant: project.typography.slant,
            strokeWeight: project.typography.strokeWeight,
            inkColor: color,
            inkOpacity: project.typography.inkOpacity,
            randomness: project.typography.randomness,
          }
        );
      });

      if (options.selectedBlockId === block.id) {
        const bh = Math.max(fSize * 1.4, lines.length * fSize * project.typography.lineHeight);
        ctx.save();
        ctx.strokeStyle = '#0066CC';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(bx - 8, by - 6, bw + 16, bh + 12);
        ctx.fillStyle = '#0066CC';
        ctx.fillRect(bx - 8, by - 22, 68, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px "Noto Sans SC", sans-serif';
        ctx.fillText('可拖拽移动', bx - 1, by - 10);
        ctx.restore();
      }
    }
  }

  // Render freehand pen signature/annotation strokes for this page
  for (const stroke of project.freehandStrokes) {
    if (stroke.pageIndex !== safePageIdx || stroke.points.length === 0) continue;
    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.globalAlpha = clamp(stroke.opacity, 10, 100) / 100;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (stroke.points.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke.points[0].x * width, stroke.points[0].y * height, stroke.size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (let i = 1; i < stroke.points.length; i++) {
        const a = stroke.points[i - 1];
        const b = stroke.points[i];
        ctx.lineWidth = Math.max(0.8, stroke.size * ((a.p + b.p) * 0.5));
        ctx.beginPath();
        ctx.moveTo(a.x * width, a.y * height);
        ctx.lineTo(b.x * width, b.y * height);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  ctx.restore();
  return { totalPages: Math.max(1, pages.length), width, height };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportPageToSvg(
  project: ProjectDocument,
  font: HandwritingFont,
  pageIndex: number,
  transparentBg: boolean
): string {
  const { width, height } = getPaperSize(project.paperSize, project.orientation);
  const margins = getEffectiveMargins(project);
  const lineStep = project.typography.fontSize * project.typography.lineHeight;
  const pages = computeProjectPages(project, font);
  const page = pages[clamp(pageIndex, 0, Math.max(0, pages.length - 1))];

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];

  if (!transparentBg) {
    const bgColor = project.templateId === 'vintage' ? '#EFECE4' : project.paperTint || '#FFFFFF';
    parts.push(`<rect width="${width}" height="${height}" fill="${escapeXml(bgColor)}" />`);
    if (project.templateId === 'lined' || project.templateId === 'notebook' || project.templateId === 'letter') {
      const step = Math.max(28, lineStep);
      const x1 = project.templateId === 'notebook' ? 82 : 42;
      for (let y = margins.top + step * 0.78; y < height - 42; y += step) {
        parts.push(
          `<line x1="${x1}" y1="${y.toFixed(1)}" x2="${width - 42}" y2="${y.toFixed(1)}" stroke="rgba(100,128,168,0.25)" stroke-width="1" />`
        );
      }
    }
    if (project.templateId === 'grid') {
      for (let x = 26; x < width; x += 26) {
        parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="rgba(71,85,105,0.12)" stroke-width="1" />`);
      }
      for (let y = 26; y < height; y += 26) {
        parts.push(`<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="rgba(71,85,105,0.12)" stroke-width="1" />`);
      }
    }
  }

  const contentWidth = width - margins.left - margins.right;
  const baseAlpha = clamp(project.typography.inkOpacity, 10, 100) / 100;

  if (page) {
    for (const line of page.lines) {
      const baselineY = margins.top + line.lineIndex * lineStep + project.typography.fontSize * 0.84;
      let cursorX = margins.left;
      if (project.typography.align === 'center') {
        cursorX += Math.max(0, (contentWidth - line.width) / 2);
      } else if (project.typography.align === 'right') {
        cursorX += Math.max(0, contentWidth - line.width);
      }

      const chars = Array.from(line.text);
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        if (ch === ' ') {
          cursorX += project.typography.fontSize * 0.34 + project.typography.letterSpacing;
          continue;
        }
        const wide = isWideChar(ch);
        const adv = project.typography.fontSize * (wide ? 0.94 : 0.56) * font.defaultParams.aspectRatio;
        const jitter = computeGlyphJitter({
          seed: project.seed,
          lineIndex: line.globalLineIndex,
          charIndex: i,
          fontSize: project.typography.fontSize,
          randomness: project.typography.randomness,
          baselineWave: font.defaultParams.baselineWave,
          aspectRatio: font.defaultParams.aspectRatio,
        });
        const cx = cursorX + adv * 0.5 + jitter.dx;
        const cy = baselineY + jitter.dy;
        const rotDeg = ((jitter.rotationRad * 180) / Math.PI).toFixed(2);
        const alpha = (baseAlpha * jitter.opacityFactor).toFixed(3);
        const customStrokes = font.glyphs[ch];

        if (customStrokes && customStrokes.length > 0) {
          const boxW = wide ? project.typography.fontSize * 0.96 : project.typography.fontSize * 0.72;
          const boxH = project.typography.fontSize * 1.04;
          const sw = Math.max(1.2, (project.typography.fontSize / 15) * project.typography.strokeWeight).toFixed(2);
          parts.push(
            `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) skewX(${(-project.typography.slant).toFixed(1)}) rotate(${rotDeg})" opacity="${alpha}">`
          );
          for (const st of customStrokes) {
            if (st.points.length < 2) continue;
            const d = st.points
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(-boxW * 0.5 + p.x * boxW).toFixed(1)} ${(-boxH * 0.78 + p.y * boxH).toFixed(1)}`)
              .join(' ');
            parts.push(
              `<path d="${d}" fill="none" stroke="${escapeXml(project.typography.inkColor)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
            );
          }
          parts.push(`</g>`);
        } else {
          parts.push(
            `<text x="0" y="0" font-family="${escapeXml(font.cssFamily)}" font-size="${project.typography.fontSize}" font-weight="${font.baseWeight}" fill="${escapeXml(project.typography.inkColor)}" opacity="${alpha}" text-anchor="middle" transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) skewX(${(-project.typography.slant).toFixed(1)}) rotate(${rotDeg}) scale(${jitter.scaleX.toFixed(3)},${jitter.scaleY.toFixed(3)})">${escapeXml(ch)}</text>`
          );
        }
        cursorX += adv + project.typography.letterSpacing;
      }
    }
  }

  for (const stroke of project.freehandStrokes) {
    if (stroke.pageIndex !== pageIndex || stroke.points.length < 2) continue;
    const d = stroke.points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.x * width).toFixed(1)} ${(p.y * height).toFixed(1)}`)
      .join(' ');
    parts.push(
      `<path d="${d}" fill="none" stroke="${escapeXml(stroke.color)}" stroke-width="${stroke.size.toFixed(1)}" stroke-opacity="${(stroke.opacity / 100).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" />`
    );
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export function renderFontSpecimenCanvas(
  canvas: HTMLCanvasElement,
  font: HandwritingFont,
  text: string,
  fontSize: number,
  inkColor: string,
  width = 460,
  height = 112
): void {
  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  // Subtle horizontal baseline
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(12, height * 0.68 + 0.5);
  ctx.lineTo(width - 12, height * 0.68 + 0.5);
  ctx.stroke();

  const clippedText = text.trim() || font.sampleLine;
  drawHandwrittenLine(ctx, clippedText.slice(0, 26), 14, height * 0.66, 0, font, {
    seed: 1024 + font.name.length * 13,
    fontSize: clamp(fontSize, 18, 42),
    letterSpacing: font.defaultParams.letterSpacing,
    slant: font.defaultParams.slant,
    strokeWeight: font.defaultParams.strokeWeight,
    inkColor,
    inkOpacity: 94,
    randomness: font.defaultParams.randomness,
  });

  ctx.restore();
}
