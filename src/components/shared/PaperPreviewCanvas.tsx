import { useEffect, useRef, useState } from 'react';
import type { HandwritingFont, ProjectDocument } from '../../types';
import { renderProjectPage } from '../../engine/handwritingRenderer';
import { ASSET_VINTAGE_PAPER } from '../../data/catalog';

let cachedVintageImg: HTMLImageElement | null = null;
let vintagePromise: Promise<HTMLImageElement | null> | null = null;

export function getVintagePaperImage(): Promise<HTMLImageElement | null> {
  if (cachedVintageImg) return Promise.resolve(cachedVintageImg);
  if (vintagePromise) return vintagePromise;
  vintagePromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedVintageImg = img;
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = ASSET_VINTAGE_PAPER;
  });
  return vintagePromise;
}

interface PaperPreviewCanvasProps {
  project: ProjectDocument;
  font: HandwritingFont;
  pageIndex?: number;
  scale?: number;
  className?: string;
  transparentBg?: boolean;
  ariaLabel?: string;
}

export function PaperPreviewCanvas({
  project,
  font,
  pageIndex = 0,
  scale = 0.55,
  className = 'w-full h-auto block',
  transparentBg = false,
  ariaLabel,
}: PaperPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fontsReadyTick, setFontsReadyTick] = useState(0);
  const [vintageImg, setVintageImg] = useState<HTMLImageElement | null>(cachedVintageImg);
  const [bgImg, setBgImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (project.templateId === 'vintage' && !vintageImg) {
      getVintagePaperImage().then((img) => {
        if (img) setVintageImg(img);
      });
    }
  }, [project.templateId, vintageImg]);

  useEffect(() => {
    const src = project.backgroundImage?.dataUrl;
    if (!src) {
      setBgImg(null);
      return;
    }
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (active) setBgImg(img);
    };
    img.src = src;
    return () => {
      active = false;
    };
  }, [project.backgroundImage?.dataUrl]);

  useEffect(() => {
    let active = true;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (active) setFontsReadyTick((t) => t + 1);
      });
    }
    return () => {
      active = false;
    };
  }, [font.cssFamily]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderProjectPage(canvas, {
      project,
      font,
      pageIndex,
      scale,
      transparentBg,
      vintageImageElement: vintageImg,
      bgImageElement: bgImg,
    });
  }, [project, font, pageIndex, scale, transparentBg, vintageImg, bgImg, fontsReadyTick]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-label={ariaLabel ?? `${project.title} 预览`}
      role="img"
    />
  );
}
