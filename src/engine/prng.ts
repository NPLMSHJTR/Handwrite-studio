/**
 * Deterministic seeded PRNG (Mulberry32) and glyph micro-variation math.
 * Pure functions with zero DOM dependencies so canvas previews and exports match identically.
 */

export function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export interface GlyphJitter {
  dx: number;
  dy: number;
  rotationRad: number;
  scaleX: number;
  scaleY: number;
  opacityFactor: number;
}

export interface GlyphJitterInput {
  seed: number;
  lineIndex: number;
  charIndex: number;
  fontSize: number;
  randomness: number; // 0..100
  baselineWave: number; // 0..100
  aspectRatio: number; // ~0.8..1.2
}

export function computeGlyphJitter(input: GlyphJitterInput): GlyphJitter {
  const r = clamp(input.randomness, 0, 100) / 100;
  const wave = clamp(input.baselineWave, 0, 100) / 100;
  const rng = mulberry32(
    (input.seed * 2654435761 + input.lineIndex * 97531 + input.charIndex * 7919) >>> 0
  );

  // Triangular-like noise centered near 0 feels more organic than uniform spikes
  const tri = () => (rng() + rng() - 1);

  const linePhase = (input.lineIndex * 1.37 + (input.seed % 19) * 0.21);
  const waveOffset =
    Math.sin(input.charIndex * 0.24 + linePhase) * input.fontSize * 0.055 * wave * (0.35 + r * 0.65);

  const dx = tri() * input.fontSize * 0.065 * r;
  const dy = tri() * input.fontSize * 0.085 * r + waveOffset;
  const rotationRad = tri() * 0.095 * r; // up to ~5.4 deg
  const scaleVar = 1 + tri() * 0.07 * r;
  const scaleX = scaleVar * clamp(input.aspectRatio, 0.72, 1.3) * (1 + tri() * 0.03 * r);
  const scaleY = scaleVar * (1 + tri() * 0.035 * r);
  const opacityFactor = clamp(1 - rng() * 0.14 * r, 0.72, 1);

  return { dx, dy, rotationRad, scaleX, scaleY, opacityFactor };
}
