import { useEffect, useRef, useState } from 'react';
import type { HandwritingFont } from '../../types';
import { renderFontSpecimenCanvas } from '../../engine/handwritingRenderer';

interface FontSpecimenCanvasProps {
  font: HandwritingFont;
  text?: string;
  fontSize?: number;
  width?: number;
  height?: number;
  className?: string;
  isDark?: boolean;
}

export function FontSpecimenCanvas({
  font,
  text,
  fontSize = 30,
  width = 460,
  height = 96,
  className = 'w-full h-auto block',
  isDark = false,
}: FontSpecimenCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (active) setTick((t) => t + 1);
      });
    }
    return () => {
      active = false;
    };
  }, [font.cssFamily]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ink = isDark ? '#F1F3F5' : '#181C22';
    renderFontSpecimenCanvas(canvas, font, text ?? font.sampleLine, fontSize, ink, width, height);
  }, [font, text, fontSize, width, height, isDark, tick]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      role="img"
      aria-label={`${font.name} 字体示例`}
    />
  );
}
