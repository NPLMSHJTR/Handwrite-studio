export type NavPage =
  | 'home'
  | 'editor'
  | 'training'
  | 'fonts'
  | 'templates'
  | 'export'
  | 'collab'
  | 'settings';

export type FontCategory =
  | '日常随笔'
  | '钢笔字'
  | '圆润可爱'
  | '潦草速记'
  | '学生笔记'
  | '书信风格';

export interface StrokePoint {
  x: number; // Normalized 0..1 inside glyph box
  y: number; // Normalized 0..1 inside glyph box
  p: number; // Simulated pressure 0.35..1.45
}

export interface GlyphStroke {
  points: StrokePoint[];
  widthFactor: number;
}

export type CustomGlyphMap = Record<string, GlyphStroke[]>;

export interface FontStyleParams {
  slant: number; // degrees, -16..24
  strokeWeight: number; // 0.6..2.2
  randomness: number; // 0..100
  letterSpacing: number; // px offset -6..24
  lineHeight: number; // multiplier 1.2..2.8
  aspectRatio: number; // width/height ratio 0.78..1.22
  baselineWave: number; // 0..100
  connectStrength: number; // 0..100 subtle cursive ligature flick
}

export interface HandwritingFont {
  id: string;
  name: string;
  englishName: string;
  category: FontCategory;
  description: string;
  cssFamily: string;
  isCustom: boolean;
  isFavorite: boolean;
  baseWeight: number;
  defaultParams: FontStyleParams;
  sampleLine: string;
  glyphs: CustomGlyphMap;
  createdAt: string;
  updatedAt: string;
  trainingStatus?: 'draft' | 'training' | 'ready';
  trainingProgress?: number;
  designer?: string;
  version?: string;
  sampleAnalysis?: SampleAnalysisResult;
}

export type PaperTemplateId =
  | 'blank'
  | 'lined'
  | 'grid'
  | 'notebook'
  | 'letter'
  | 'vintage'
  | 'cornell'
  | 'composition'
  | 'custom';

export type PaperSizeId = 'a4' | 'a5' | 'letter' | 'square' | 'note';

export type PaperOrientation = 'portrait' | 'landscape';

export type BackgroundFit = 'cover' | 'contain' | 'fill' | 'center';

export interface BackgroundImageConfig {
  dataUrl: string;
  name: string;
  opacity: number; // 0..100
  scale: number; // 40..220
  offsetX: number; // -50..50 (%)
  offsetY: number; // -50..50 (%)
  fit: BackgroundFit;
}

export interface CustomPaperTemplate {
  id: string;
  name: string;
  category: '自定义';
  background: BackgroundImageConfig;
  createdAt: string;
}

export interface TypographyConfig {
  fontId: string;
  fontSize: number; // 18..72
  letterSpacing: number; // -6..24
  lineHeight: number; // 1.2..2.8
  slant: number; // -16..24
  strokeWeight: number; // 0.6..2.2
  inkColor: string;
  inkOpacity: number; // 40..100
  randomness: number; // 0..100
  marginX: number; // 28..140
  marginY: number; // 32..160
  align: 'left' | 'center' | 'right';
}

export interface TextBlock {
  id: string;
  label: string;
  text: string;
  x: number; // relative offset 0..1 of paper width (used for floating secondary blocks)
  y: number; // relative offset 0..1 of paper height
  width: number; // relative 0.2..0.9
  isPrimary: boolean;
  fontSizeOverride?: number;
  inkColorOverride?: string;
}

export interface FreehandStroke {
  id: string;
  pageIndex: number;
  color: string;
  size: number;
  opacity: number;
  points: { x: number; y: number; p: number }[]; // Normalized 0..1 of paper
}

export interface ProjectSnapshot {
  id: string;
  label: string;
  author: string;
  createdAt: string;
  text: string;
  fontId: string;
  templateId: PaperTemplateId;
  charDelta: number;
  typography: TypographyConfig;
}

export type CollaboratorRole = 'owner' | 'editor' | 'commenter' | 'viewer';

export interface Collaborator {
  id: string;
  name: string;
  email: string;
  role: CollaboratorRole;
  initials: string;
  accent: string;
  lastActive: string;
  isOnline: boolean;
}

export interface CommentReply {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

export interface ProjectComment {
  id: string;
  author: string;
  authorRole: string;
  body: string;
  createdAt: string;
  resolved: boolean;
  anchorText?: string;
  replies: CommentReply[];
}

export type SyncStatus = 'synced' | 'pending' | 'offline';

export interface ProjectDocument {
  id: string;
  title: string;
  text: string;
  seed: number;
  typography: TypographyConfig;
  templateId: PaperTemplateId;
  customTemplateId?: string;
  paperSize: PaperSizeId;
  orientation: PaperOrientation;
  paperTint: string;
  backgroundImage?: BackgroundImageConfig;
  extraBlocks: TextBlock[];
  freehandStrokes: FreehandStroke[];
  snapshots: ProjectSnapshot[];
  collaborators: Collaborator[];
  comments: ProjectComment[];
  syncStatus: SyncStatus;
  updatedAt: string;
  createdAt: string;
}

export interface ExportRecord {
  id: string;
  fileName: string;
  kind: 'image' | 'pdf' | 'font';
  format: string;
  detail: string;
  sizeBytes: number;
  createdAt: string;
}

export interface SampleBoundingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SampleAnalysisResult {
  fileName: string;
  width: number;
  height: number;
  detectedGlyphs: number;
  inkDensity: number; // 0..100%
  estimatedSlant: number; // degrees
  estimatedWeight: number; // 0.6..2.2
  estimatedRandomness: number; // 0..100
  baselineRegularity: number; // 0..100%
  suggestedCategory: FontCategory;
  summary: string;
  boxes: SampleBoundingBox[];
  previewDataUrl: string;
  analyzedAt: string;
}

export interface TrainingTask {
  fontId: string;
  fontName: string;
  progress: number; // 0..100
  stage: string;
  status: 'running' | 'completed' | 'cancelled';
  startedAt: string;
}

export interface ConflictState {
  projectId: string;
  collaboratorName: string;
  baseText: string;
  localText: string;
  remoteText: string;
  detectedAt: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';

export interface UserSettings {
  displayName: string;
  email: string;
  signature: string;
  theme: ThemeMode;
  defaultPaperSize: PaperSizeId;
  defaultZoom: number;
  autoSave: boolean;
  autoSaveSeconds: number;
  offlineMode: boolean;
  encryptLocalFonts: boolean;
  defaultShareRole: Exclude<CollaboratorRole, 'owner'>;
  reduceMotion: boolean;
  showPageGuides: boolean;
}
