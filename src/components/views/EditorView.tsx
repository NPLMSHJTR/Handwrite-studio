import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronLeft,
  ChevronRight,
  Eraser,
  ImagePlus,
  Layers,
  Minus,
  Pen,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import type {
  BackgroundFit,
  FreehandStroke,
  PaperSizeId,
  PaperTemplateId,
} from '../../types';
import type { StudioStore } from '../../store/useStudioStore';
import {
  INK_PRESETS,
  PAPER_TEMPLATES,
  PAPER_TINTS,
  SAMPLE_TEXT_SNIPPETS,
} from '../../data/catalog';
import { PAPER_DIMENSIONS, countReadableStats, getPaperSize } from '../../engine/layoutEngine';
import { renderProjectPage } from '../../engine/handwritingRenderer';
import { getVintagePaperImage } from '../shared/PaperPreviewCanvas';
import { SliderField } from '../shared/SliderField';
import { makeId, readFileAsDataUrl } from '../../utils/fileHelpers';

const ZOOM_STEPS = [50, 65, 80, 100, 125, 150] as const;
type ZoomLevel = (typeof ZOOM_STEPS)[number];

const ZOOM_WIDTH_PORTRAIT: Record<ZoomLevel, string> = {
  50: 'w-[340px] max-w-full',
  65: 'w-[440px] max-w-full',
  80: 'w-[540px] max-w-full',
  100: 'w-[680px]',
  125: 'w-[840px]',
  150: 'w-[1000px]',
};

const ZOOM_WIDTH_LANDSCAPE: Record<ZoomLevel, string> = {
  50: 'w-[440px] max-w-full',
  65: 'w-[560px] max-w-full',
  80: 'w-[680px] max-w-full',
  100: 'w-[860px]',
  125: 'w-[1060px]',
  150: 'w-[1260px]',
};

export function EditorView({ store }: { store: StudioStore }) {
  const { activeProject: project, activeFont: font } = store;

  const [leftTab, setLeftTab] = useState<'text' | 'blocks' | 'pen'>('text');
  const [rightTab, setRightTab] = useState<'typography' | 'paper'>('typography');
  const [mobilePane, setMobilePane] = useState<'canvas' | 'text' | 'inspector'>('canvas');
  const [pageIndex, setPageIndex] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [zoom, setZoom] = useState<ZoomLevel>(65);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [penSize, setPenSize] = useState(2.8);
  const [penColor, setPenColor] = useState('#1D3557');
  const [fontsTick, setFontsTick] = useState(0);
  const [vintageImg, setVintageImg] = useState<HTMLImageElement | null>(null);
  const [bgImg, setBgImg] = useState<HTMLImageElement | null>(null);
  const [newBlockText, setNewBlockText] = useState('');
  const [newBlockError, setNewBlockError] = useState('');
  const [snapshotModalOpen, setSnapshotModalOpen] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const draggingBlockRef = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const activeStrokeRef = useRef<FreehandStroke | null>(null);
  const lastPointTimeRef = useRef<number>(0);

  const drawMode = leftTab === 'pen';
  const stats = useMemo(() => countReadableStats(project.text), [project.text]);
  const paperDims = useMemo(
    () => getPaperSize(project.paperSize, project.orientation),
    [project.paperSize, project.orientation]
  );

  // Reset page index when switching projects
  useEffect(() => {
    setPageIndex(0);
    setSelectedBlockId(null);
  }, [project.id]);

  // Load vintage paper image lazily when needed
  useEffect(() => {
    if (project.templateId === 'vintage' && !vintageImg) {
      getVintagePaperImage().then((img) => {
        if (img) setVintageImg(img);
      });
    }
  }, [project.templateId, vintageImg]);

  // Load custom background image
  useEffect(() => {
    const src = project.backgroundImage?.dataUrl;
    if (!src) {
      setBgImg(null);
      return;
    }
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (alive) setBgImg(img);
    };
    img.src = src;
    return () => {
      alive = false;
    };
  }, [project.backgroundImage?.dataUrl]);

  // Refresh canvas when Google Fonts finish loading
  useEffect(() => {
    let alive = true;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (alive) setFontsTick((t) => t + 1);
      });
    }
    return () => {
      alive = false;
    };
  }, [font.cssFamily]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'TEXTAREA' ||
          (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'text'));

      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSnapshotModalOpen(true);
        return;
      }
      if (isEditable) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        store.undo();
      } else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);

  // Render live canvas
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const renderScale = Math.max(1, dpr * (zoom >= 125 ? 1.25 : 1));
    const docToDraw = activeStrokeRef.current
      ? {
          ...project,
          freehandStrokes: [...project.freehandStrokes, activeStrokeRef.current],
        }
      : project;

    const info = renderProjectPage(canvas, {
      project: docToDraw,
      font,
      pageIndex,
      scale: renderScale,
      showGuides: store.settings.showPageGuides,
      vintageImageElement: vintageImg,
      bgImageElement: bgImg,
      selectedBlockId: leftTab === 'blocks' ? selectedBlockId : null,
    });
    if (info.totalPages !== totalPages) {
      setTotalPages(info.totalPages);
      if (pageIndex >= info.totalPages) {
        setPageIndex(Math.max(0, info.totalPages - 1));
      }
    }
  }, [
    bgImg,
    font,
    leftTab,
    pageIndex,
    project,
    selectedBlockId,
    store.settings.showPageGuides,
    totalPages,
    vintageImg,
    zoom,
  ]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(redraw);
    return () => window.cancelAnimationFrame(raf);
  }, [redraw, fontsTick]);

  const getNormalizedCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = getNormalizedCoords(e);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (drawMode) {
      lastPointTimeRef.current = performance.now();
      activeStrokeRef.current = {
        id: makeId('stk'),
        pageIndex,
        color: penColor,
        size: penSize,
        opacity: 94,
        points: [{ x: pos.x, y: pos.y, p: 0.9 }],
      };
      redraw();
      return;
    }

    // Hit-test secondary draggable text blocks on page 0
    if (pageIndex === 0) {
      const hit = [...project.extraBlocks].reverse().find((b) => {
        const lineCount = Math.max(1, b.text.split('\n').length);
        const fSize = b.fontSizeOverride ?? project.typography.fontSize * 0.88;
        const bh = Math.max(0.06, (lineCount * fSize * project.typography.lineHeight) / paperDims.height);
        return pos.x >= b.x - 0.02 && pos.x <= b.x + b.width + 0.02 && pos.y >= b.y - 0.02 && pos.y <= b.y + bh + 0.02;
      });

      if (hit) {
        setSelectedBlockId(hit.id);
        setLeftTab('blocks');
        draggingBlockRef.current = {
          id: hit.id,
          offsetX: pos.x - hit.x,
          offsetY: pos.y - hit.y,
        };
      } else {
        setSelectedBlockId(null);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = getNormalizedCoords(e);

    if (drawMode && activeStrokeRef.current) {
      const now = performance.now();
      const pts = activeStrokeRef.current.points;
      const last = pts[pts.length - 1];
      const dist = Math.hypot(pos.x - last.x, pos.y - last.y);
      if (dist < 0.002) return;
      const dt = Math.max(4, now - lastPointTimeRef.current);
      const speed = dist / dt;
      const pressure = Math.min(1.4, Math.max(0.45, 1.15 - speed * 120));
      pts.push({ x: pos.x, y: pos.y, p: pressure });
      lastPointTimeRef.current = now;
      redraw();
      return;
    }

    if (draggingBlockRef.current) {
      const drag = draggingBlockRef.current;
      const nextX = Math.min(0.88, Math.max(0.02, pos.x - drag.offsetX));
      const nextY = Math.min(0.92, Math.max(0.02, pos.y - drag.offsetY));
      store.updateActiveProject(
        (p) => ({
          ...p,
          extraBlocks: p.extraBlocks.map((b) =>
            b.id === drag.id ? { ...b, x: nextX, y: nextY } : b
          ),
        }),
        false
      );
    }
  };

  const handlePointerUp = () => {
    if (drawMode && activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      store.updateActiveProject((p) => ({
        ...p,
        freehandStrokes: [...p.freehandStrokes, finished],
      }));
      return;
    }
    if (draggingBlockRef.current) {
      draggingBlockRef.current = null;
      // Record final position snapshot in undo history
      store.updateActiveProject((p) => ({ ...p }), true);
    }
  };

  const handleFontChange = (fontId: string) => {
    const picked = store.fonts.find((f) => f.id === fontId);
    if (!picked) return;
    store.updateActiveTypography({
      fontId: picked.id,
      slant: picked.defaultParams.slant,
      strokeWeight: picked.defaultParams.strokeWeight,
      randomness: picked.defaultParams.randomness,
      letterSpacing: picked.defaultParams.letterSpacing,
      lineHeight: picked.defaultParams.lineHeight,
    });
  };

  const handleBackgroundUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      store.updateActiveProject((p) => ({
        ...p,
        templateId: 'custom',
        backgroundImage: {
          dataUrl,
          name: file.name,
          opacity: 90,
          scale: 100,
          offsetX: 0,
          offsetY: 0,
          fit: 'cover',
        },
      }));
      store.notify(`已载入自定义背景「${file.name}」`, 'success');
    } catch {
      store.notify('背景图片读取失败，请尝试 PNG 或 JPG 文件', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlockText.trim()) {
      setNewBlockError('请输入要添加的文本块内容');
      return;
    }
    setNewBlockError('');
    const created = {
      id: makeId('blk'),
      label: `文本块 ${project.extraBlocks.length + 1}`,
      text: newBlockText.trim(),
      x: 0.52,
      y: 0.72,
      width: 0.36,
      isPrimary: false,
      fontSizeOverride: Math.max(18, project.typography.fontSize - 3),
    };
    store.updateActiveProject((p) => ({
      ...p,
      extraBlocks: [...p.extraBlocks, created],
    }));
    setSelectedBlockId(created.id);
    setNewBlockText('');
    setPageIndex(0);
    store.notify('已添加文本块，可在画布上直接拖拽定位', 'info');
  };

  const handleSaveSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    store.saveSnapshot(snapshotLabel);
    setSnapshotLabel('');
    setSnapshotModalOpen(false);
  };

  const stepZoom = (dir: -1 | 1) => {
    const idx = ZOOM_STEPS.indexOf(zoom);
    const next = Math.min(ZOOM_STEPS.length - 1, Math.max(0, idx + dir));
    setZoom(ZOOM_STEPS[next]);
  };

  const customFonts = store.fonts.filter((f) => f.isCustom);
  const builtinFonts = store.fonts.filter((f) => !f.isCustom);
  const zoomWidthClass =
    project.orientation === 'landscape' ? ZOOM_WIDTH_LANDSCAPE[zoom] : ZOOM_WIDTH_PORTRAIT[zoom];

  const pageStrokesCount = project.freehandStrokes.filter((s) => s.pageIndex === pageIndex).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Editor Sub-Toolbar */}
      <div className="px-3 sm:px-4 py-2 bg-white dark:bg-[#14171C] border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <label htmlFor="project-title-input" className="sr-only">
            项目标题
          </label>
          <input
            id="project-title-input"
            type="text"
            value={project.title}
            onChange={(e) =>
              store.updateActiveProject((p) => ({ ...p, title: e.target.value }), false)
            }
            onBlur={() => {
              if (!project.title.trim()) {
                store.updateActiveProject((p) => ({ ...p, title: '未命名手写稿' }), false);
              }
            }}
            className="text-sm font-semibold bg-transparent border border-transparent hover:border-slate-200 focus:border-[#0066CC] dark:hover:border-white/10 rounded-md px-2 py-1 text-slate-900 dark:text-slate-100 max-w-[180px] sm:max-w-[240px] truncate"
          />
          <span className="hidden sm:inline text-xs text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
            {stats.nonSpace} 字 · 共 {totalPages} 页
          </span>
        </div>

        {/* Mobile pane switcher */}
        <div className="flex lg:hidden items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.07]">
          {(
            [
              ['canvas', '画布'],
              ['text', '文本'],
              ['inspector', '属性'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMobilePane(id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                mobilePane === id
                  ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={store.undo}
            disabled={!store.canUndo}
            aria-label="撤销"
            title="撤销 (Ctrl/Cmd+Z)"
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent dark:text-slate-300 dark:hover:bg-white/[0.06]"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={store.redo}
            disabled={!store.canRedo}
            aria-label="重做"
            title="重做 (Ctrl/Cmd+Shift+Z)"
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent dark:text-slate-300 dark:hover:bg-white/[0.06]"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <span className="w-px h-4 bg-slate-200 dark:bg-white/10 mx-1" aria-hidden="true" />
          <button
            type="button"
            onClick={() =>
              store.updateActiveProject((p) => ({
                ...p,
                seed: Math.floor(Math.random() * 900000) + 100000,
              }))
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">换一版笔迹</span>
          </button>
          <button
            type="button"
            onClick={() => setSnapshotModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">存快照</span>
          </button>
        </div>
      </div>

      {/* 3-Pane Workbench */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Left Tool & Text Panel */}
        <section
          aria-label="内容与工具"
          className={`${
            mobilePane === 'text' ? 'flex' : 'hidden'
          } lg:flex flex-col w-full lg:w-[272px] lg:shrink-0 bg-white dark:bg-[#14171C] border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-white/[0.08] overflow-y-auto`}
        >
          <div className="p-2.5 border-b border-slate-200/70 dark:border-white/[0.06]">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
              {(
                [
                  ['text', '文本', Type],
                  ['blocks', '文本块', Layers],
                  ['pen', '手绘笔', Pen],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLeftTab(id)}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    leftTab === id
                      ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {leftTab === 'text' && (
            <div className="p-4 flex-1 flex flex-col gap-4">
              <div className="flex-1 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="editor-main-text"
                    className="font-medium text-slate-700 dark:text-slate-300"
                  >
                    正文内容
                  </label>
                  <button
                    type="button"
                    onClick={() => store.updateActiveProject((p) => ({ ...p, text: '' }))}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    清空
                  </button>
                </div>
                <textarea
                  id="editor-main-text"
                  value={project.text}
                  onChange={(e) =>
                    store.updateActiveProject((p) => ({ ...p, text: e.target.value }), false)
                  }
                  onBlur={() => store.updateActiveProject((p) => ({ ...p }), true)}
                  rows={14}
                  placeholder="在此输入或粘贴文本，画布将实时转换为自然手写字迹…"
                  className="w-full flex-1 min-h-[240px] rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.03] p-3 text-[13px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:bg-white dark:focus:bg-[#191D24]"
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  快速填入示例文案
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_TEXT_SNIPPETS.map((snippet) => (
                    <button
                      key={snippet.id}
                      type="button"
                      onClick={() =>
                        store.updateActiveProject((p) => ({ ...p, text: snippet.text }))
                      }
                      className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                    >
                      {snippet.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.06] text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between tabular-nums">
                <span>汉字 {stats.cjk} · 词 {stats.latinWords}</span>
                <span>{stats.paragraphs} 段</span>
              </div>
            </div>
          )}

          {leftTab === 'blocks' && (
            <div className="p-4 space-y-4">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                用于添加落款、日期、康奈尔关键词等独立文字，添加后可直接在画布第 1 页拖拽移动位置。
              </p>

              <form onSubmit={handleAddBlock} className="space-y-2" noValidate>
                <label
                  htmlFor="new-block-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  新建文本块
                </label>
                <textarea
                  id="new-block-input"
                  rows={2}
                  value={newBlockText}
                  onChange={(e) => {
                    setNewBlockText(e.target.value);
                    if (newBlockError) setNewBlockError('');
                  }}
                  placeholder="例如：林深 2026.12.21"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.03] p-2.5 text-xs text-slate-900 dark:text-slate-100"
                />
                {newBlockError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {newBlockError}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                  添加到画布
                </button>
              </form>

              <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  已添加 ({project.extraBlocks.length})
                </div>
                {project.extraBlocks.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">暂无附加文本块。</p>
                ) : (
                  <div className="space-y-2">
                    {project.extraBlocks.map((blk) => (
                      <div
                        key={blk.id}
                        className={`p-2.5 rounded-lg border space-y-2 ${
                          selectedBlockId === blk.id
                            ? 'border-[#0066CC] bg-[#0066CC]/[0.04] dark:bg-[#3B93FF]/[0.08]'
                            : 'border-slate-200/80 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBlockId(blk.id);
                              setPageIndex(0);
                            }}
                            className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate text-left"
                          >
                            {blk.label}
                          </button>
                          <button
                            type="button"
                            aria-label={`删除 ${blk.label}`}
                            onClick={() => {
                              store.updateActiveProject((p) => ({
                                ...p,
                                extraBlocks: p.extraBlocks.filter((b) => b.id !== blk.id),
                              }));
                              if (selectedBlockId === blk.id) setSelectedBlockId(null);
                            }}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          aria-label={`${blk.label} 内容`}
                          value={blk.text}
                          onChange={(e) =>
                            store.updateActiveProject(
                              (p) => ({
                                ...p,
                                extraBlocks: p.extraBlocks.map((b) =>
                                  b.id === blk.id ? { ...b, text: e.target.value } : b
                                ),
                              }),
                              false
                            )
                          }
                          className="w-full rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-[#191D24] p-1.5 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {leftTab === 'pen' && (
            <div className="p-4 space-y-5">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                手绘笔模式已开启。在右侧画布上直接用鼠标、触控板或手写笔书写签名与批注，速度越慢笔迹越饱满。
              </p>

              <SliderField
                label="笔尖粗细"
                value={penSize}
                min={1}
                max={10}
                step={0.2}
                unit=" px"
                onChange={setPenSize}
              />

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  手绘墨色
                </div>
                <div className="flex flex-wrap gap-2">
                  {INK_PRESETS.map((ink) => (
                    <button
                      key={ink.id}
                      type="button"
                      aria-label={`选择手绘颜色 ${ink.label}`}
                      onClick={() => setPenColor(ink.hex)}
                      className={`w-7 h-7 rounded-full ${ink.swatchClass} transition-transform ${
                        penColor.toLowerCase() === ink.hex.toLowerCase()
                          ? 'ring-2 ring-offset-2 ring-[#0066CC] dark:ring-offset-[#14171C] scale-105'
                          : 'hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.06] space-y-2">
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  当前页手绘笔画：{pageStrokesCount} 笔
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pageStrokesCount === 0}
                    onClick={() =>
                      store.updateActiveProject((p) => {
                        const idx = [...p.freehandStrokes]
                          .reverse()
                          .findIndex((s) => s.pageIndex === pageIndex);
                        if (idx === -1) return p;
                        const removeAt = p.freehandStrokes.length - 1 - idx;
                        return {
                          ...p,
                          freehandStrokes: p.freehandStrokes.filter((_, i) => i !== removeAt),
                        };
                      })
                    }
                    className="flex-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                  >
                    撤销一笔
                  </button>
                  <button
                    type="button"
                    disabled={pageStrokesCount === 0}
                    onClick={() =>
                      store.updateActiveProject((p) => ({
                        ...p,
                        freehandStrokes: p.freehandStrokes.filter((s) => s.pageIndex !== pageIndex),
                      }))
                    }
                    className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-red-600 dark:text-red-400 disabled:opacity-40 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    清空本页
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Center Live Canvas Stage */}
        <section
          aria-label="手写实时画布"
          className={`${
            mobilePane === 'canvas' ? 'flex' : 'hidden'
          } lg:flex flex-1 min-w-0 flex-col workbench-stage relative overflow-hidden`}
        >
          <div className="flex-1 overflow-auto p-4 sm:p-8 flex items-start justify-center">
            <div
              className={`${zoomWidthClass} shrink-0 bg-white shadow-[0_12px_36px_rgba(15,23,42,0.14)] dark:shadow-[0_16px_42px_rgba(0,0,0,0.55)] ring-1 ring-black/[0.06]`}
            >
              <canvas
                ref={canvasRef}
                data-testid="editor-canvas"
                data-font-id={font.id}
                data-template-id={project.templateId}
                data-text-length={project.text.length}
                data-page-count={totalPages}
                data-stroke-count={project.freehandStrokes.length}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`w-full h-auto block touch-none ${
                  drawMode ? 'cursor-crosshair' : 'cursor-default'
                }`}
              />
            </div>
          </div>

          {/* Floating Bottom Zoom & Pagination Bar */}
          <div className="px-4 py-2.5 flex items-center justify-center pointer-events-none">
            <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/92 dark:bg-[#181C23]/92 backdrop-blur-md border border-slate-200/90 dark:border-white/10 shadow-sm text-xs">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="缩小画布"
                  onClick={() => stepZoom(-1)}
                  disabled={zoom === ZOOM_STEPS[0]}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono w-10 text-center tabular-nums text-slate-700 dark:text-slate-200">
                  {zoom}%
                </span>
                <button
                  type="button"
                  aria-label="放大画布"
                  onClick={() => stepZoom(1)}
                  disabled={zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <span className="w-px h-3.5 bg-slate-200 dark:bg-white/10" aria-hidden="true" />

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="上一页"
                  disabled={pageIndex === 0}
                  onClick={() => setPageIndex((i) => Math.max(0, i - 1))}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="tabular-nums text-slate-700 dark:text-slate-200 px-1 whitespace-nowrap">
                  {pageIndex + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  aria-label="下一页"
                  disabled={pageIndex >= totalPages - 1}
                  onClick={() => setPageIndex((i) => Math.min(totalPages - 1, i + 1))}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Right Properties Inspector */}
        <section
          aria-label="排版与纸张属性"
          className={`${
            mobilePane === 'inspector' ? 'flex' : 'hidden'
          } lg:flex flex-col w-full lg:w-[288px] lg:shrink-0 bg-white dark:bg-[#14171C] border-t lg:border-t-0 lg:border-l border-slate-200/80 dark:border-white/[0.08] overflow-y-auto`}
        >
          <div className="p-2.5 border-b border-slate-200/70 dark:border-white/[0.06]">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => setRightTab('typography')}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  rightTab === 'typography'
                    ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                字体排版
              </button>
              <button
                type="button"
                onClick={() => setRightTab('paper')}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  rightTab === 'paper'
                    ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                纸张背景
              </button>
            </div>
          </div>

          {rightTab === 'typography' ? (
            <div className="p-4 space-y-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="editor-font-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  手写字体
                </label>
                <select
                  id="editor-font-select"
                  value={project.typography.fontId}
                  onChange={(e) => handleFontChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#1A1E25] px-2.5 py-2 text-[13px] text-slate-900 dark:text-slate-100"
                >
                  {customFonts.length > 0 && (
                    <optgroup label="我的专属字体">
                      {customFonts.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}（{Object.keys(f.glyphs).length} 字形）
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="内置手写字库">
                    {builtinFonts.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} · {f.category}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  对齐方式
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
                  {(
                    [
                      ['left', '左对齐', AlignLeft],
                      ['center', '居中', AlignCenter],
                      ['right', '右对齐', AlignRight],
                    ] as const
                  ).map(([val, label, Icon]) => (
                    <button
                      key={val}
                      type="button"
                      aria-label={label}
                      onClick={() => store.updateActiveTypography({ align: val })}
                      className={`py-1.5 rounded-md flex items-center justify-center ${
                        project.typography.align === val
                          ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3.5">
                <SliderField
                  label="字号大小"
                  value={project.typography.fontSize}
                  min={18}
                  max={68}
                  unit=" px"
                  onChange={(v) => store.updateActiveTypography({ fontSize: v })}
                />
                <SliderField
                  label="字间距"
                  value={project.typography.letterSpacing}
                  min={-4}
                  max={18}
                  step={0.5}
                  unit=" px"
                  onChange={(v) => store.updateActiveTypography({ letterSpacing: v })}
                />
                <SliderField
                  label="行距倍数"
                  value={project.typography.lineHeight}
                  min={1.3}
                  max={2.8}
                  step={0.05}
                  formatValue={(v) => `${v.toFixed(2)}×`}
                  onChange={(v) => store.updateActiveTypography({ lineHeight: v })}
                />
                <SliderField
                  label="倾斜角度"
                  value={project.typography.slant}
                  min={-14}
                  max={22}
                  unit="°"
                  onChange={(v) => store.updateActiveTypography({ slant: v })}
                />
                <SliderField
                  label="笔迹粗细"
                  value={project.typography.strokeWeight}
                  min={0.7}
                  max={1.9}
                  step={0.04}
                  formatValue={(v) => v.toFixed(2)}
                  onChange={(v) => store.updateActiveTypography({ strokeWeight: v })}
                />
                <SliderField
                  label="自然随机度"
                  value={project.typography.randomness}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => store.updateActiveTypography({ randomness: v })}
                />
                <SliderField
                  label="墨水浓度"
                  value={project.typography.inkOpacity}
                  min={45}
                  max={100}
                  unit="%"
                  onChange={(v) => store.updateActiveTypography({ inkOpacity: v })}
                />
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-200/70 dark:border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    墨水颜色
                  </span>
                  <label className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5 cursor-pointer">
                    <span>{project.typography.inkColor.toUpperCase()}</span>
                    <input
                      type="color"
                      aria-label="自定义墨水颜色"
                      value={project.typography.inkColor}
                      onChange={(e) => store.updateActiveTypography({ inkColor: e.target.value })}
                      className="w-5 h-5 rounded border border-slate-300 dark:border-white/20 cursor-pointer bg-transparent"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {INK_PRESETS.map((ink) => (
                    <button
                      key={ink.id}
                      type="button"
                      title={ink.label}
                      aria-label={`墨色 ${ink.label}`}
                      onClick={() => store.updateActiveTypography({ inkColor: ink.hex })}
                      className={`w-6 h-6 rounded-full ${ink.swatchClass} ${
                        project.typography.inkColor.toLowerCase() === ink.hex.toLowerCase()
                          ? 'ring-2 ring-offset-2 ring-[#0066CC] dark:ring-offset-[#14171C]'
                          : ''
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-3.5 pt-3 border-t border-slate-200/70 dark:border-white/[0.06]">
                <SliderField
                  label="左右页边距"
                  value={project.typography.marginX}
                  min={28}
                  max={140}
                  unit=" px"
                  onChange={(v) => store.updateActiveTypography({ marginX: v })}
                />
                <SliderField
                  label="上下页边距"
                  value={project.typography.marginY}
                  min={32}
                  max={160}
                  unit=" px"
                  onChange={(v) => store.updateActiveTypography({ marginY: v })}
                />
              </div>
            </div>
          ) : (
            <div className="p-4 space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  纸张模板
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {PAPER_TEMPLATES.map((tpl) => {
                    const active = project.templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() =>
                          store.updateActiveProject((p) => ({
                            ...p,
                            templateId: tpl.id as PaperTemplateId,
                            paperTint: tpl.defaultTint,
                            backgroundImage: undefined,
                          }))
                        }
                        className={`px-2.5 py-2 rounded-lg text-xs font-medium text-left border transition-colors ${
                          active
                            ? 'border-[#0066CC] bg-[#0066CC]/[0.06] text-[#0058B3] dark:border-[#3B93FF] dark:bg-[#3B93FF]/15 dark:text-[#6EB0FF]'
                            : 'border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        {tpl.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="paper-size-select"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    纸张尺寸
                  </label>
                  <select
                    id="paper-size-select"
                    value={project.paperSize}
                    onChange={(e) =>
                      store.updateActiveProject((p) => ({
                        ...p,
                        paperSize: e.target.value as PaperSizeId,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#1A1E25] px-2 py-1.5 text-xs"
                  >
                    {Object.values(PAPER_DIMENSIONS).map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    页面方向
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
                    <button
                      type="button"
                      disabled={project.paperSize === 'square'}
                      onClick={() =>
                        store.updateActiveProject((p) => ({ ...p, orientation: 'portrait' }))
                      }
                      className={`py-1.5 rounded-md text-xs font-medium ${
                        project.orientation === 'portrait'
                          ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      竖版
                    </button>
                    <button
                      type="button"
                      disabled={project.paperSize === 'square'}
                      onClick={() =>
                        store.updateActiveProject((p) => ({ ...p, orientation: 'landscape' }))
                      }
                      className={`py-1.5 rounded-md text-xs font-medium disabled:opacity-40 ${
                        project.orientation === 'landscape'
                          ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      横版
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">纸张底色</div>
                <div className="flex flex-wrap gap-2">
                  {PAPER_TINTS.map((tint) => (
                    <button
                      key={tint.id}
                      type="button"
                      title={tint.label}
                      aria-label={`底色 ${tint.label}`}
                      onClick={() => store.updateActiveProject((p) => ({ ...p, paperTint: tint.hex }))}
                      className={`w-6 h-6 rounded-full border border-slate-300 dark:border-white/25 ${
                        tint.swatchClass
                      } ${
                        project.paperTint.toLowerCase() === tint.hex.toLowerCase()
                          ? 'ring-2 ring-offset-2 ring-[#0066CC] dark:ring-offset-[#14171C]'
                          : ''
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.06] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    自定义背景图
                  </span>
                  {project.backgroundImage && (
                    <button
                      type="button"
                      onClick={() =>
                        store.updateActiveProject((p) => ({
                          ...p,
                          templateId: p.templateId === 'custom' ? 'blank' : p.templateId,
                          backgroundImage: undefined,
                        }))
                      }
                      className="text-xs text-red-600 dark:text-red-400 hover:underline"
                    >
                      移除
                    </button>
                  )}
                </div>

                <input
                  ref={bgFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleBackgroundUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bgFileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-slate-300 dark:border-white/20 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#0066CC] hover:text-[#0066CC]"
                >
                  <ImagePlus className="w-4 h-4" />
                  {project.backgroundImage ? '更换背景图片' : '上传图片作为背景'}
                </button>

                {project.backgroundImage && (
                  <div className="space-y-3 pt-1">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="bg-fit-select"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        裁切填充方式
                      </label>
                      <select
                        id="bg-fit-select"
                        value={project.backgroundImage.fit}
                        onChange={(e) =>
                          store.updateActiveProject((p) => ({
                            ...p,
                            backgroundImage: p.backgroundImage
                              ? { ...p.backgroundImage, fit: e.target.value as BackgroundFit }
                              : undefined,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1E25] px-2 py-1.5 text-xs"
                      >
                        <option value="cover">铺满裁切 (Cover)</option>
                        <option value="contain">完整适应 (Contain)</option>
                        <option value="fill">拉伸填充 (Fill)</option>
                        <option value="center">原始居中 (Center)</option>
                      </select>
                    </div>

                    <SliderField
                      label="背景透明度"
                      value={project.backgroundImage.opacity}
                      min={10}
                      max={100}
                      unit="%"
                      onChange={(v) =>
                        store.updateActiveProject((p) => ({
                          ...p,
                          backgroundImage: p.backgroundImage
                            ? { ...p.backgroundImage, opacity: v }
                            : undefined,
                        }))
                      }
                    />
                    <SliderField
                      label="背景缩放"
                      value={project.backgroundImage.scale}
                      min={50}
                      max={200}
                      unit="%"
                      onChange={(v) =>
                        store.updateActiveProject((p) => ({
                          ...p,
                          backgroundImage: p.backgroundImage
                            ? { ...p.backgroundImage, scale: v }
                            : undefined,
                        }))
                      }
                    />
                    <SliderField
                      label="水平偏移"
                      value={project.backgroundImage.offsetX}
                      min={-40}
                      max={40}
                      unit="%"
                      onChange={(v) =>
                        store.updateActiveProject((p) => ({
                          ...p,
                          backgroundImage: p.backgroundImage
                            ? { ...p.backgroundImage, offsetX: v }
                            : undefined,
                        }))
                      }
                    />
                    <SliderField
                      label="垂直偏移"
                      value={project.backgroundImage.offsetY}
                      min={-40}
                      max={40}
                      unit="%"
                      onChange={(v) =>
                        store.updateActiveProject((p) => ({
                          ...p,
                          backgroundImage: p.backgroundImage
                            ? { ...p.backgroundImage, offsetY: v }
                            : undefined,
                        }))
                      }
                    />
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-white/[0.06] text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={store.settings.showPageGuides}
                  onChange={(e) => store.updateSettings({ showPageGuides: e.target.checked })}
                  className="rounded border-slate-300"
                />
                显示页边距参考虚线（导出时不显示）
              </label>
            </div>
          )}
        </section>
      </div>

      {/* Save Snapshot Dialog */}
      {snapshotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="snapshot-dialog-title"
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#171B22] border border-slate-200 dark:border-white/10 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="snapshot-dialog-title" className="text-sm font-semibold">
                保存版本快照
              </h2>
              <button
                type="button"
                aria-label="关闭弹窗"
                onClick={() => setSnapshotModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSnapshot} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="snapshot-label-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  版本备注
                </label>
                <input
                  id="snapshot-label-input"
                  type="text"
                  autoFocus
                  value={snapshotLabel}
                  onChange={(e) => setSnapshotLabel(e.target.value)}
                  placeholder="例如：调整字号与行距后的定稿"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSnapshotModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white"
                >
                  保存快照
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
