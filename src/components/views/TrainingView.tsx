import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Eraser,
  Play,
  Plus,
  ScanLine,
  Square,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { FontCategory, GlyphStroke, SampleAnalysisResult } from '../../types';
import type { StudioStore } from '../../store/useStudioStore';
import { BUILTIN_FONTS, FONT_CATEGORIES } from '../../data/catalog';
import { CHARSET_GROUPS, analyzeFontCoverage, type CharsetGroupId } from '../../engine/coverage';
import { drawNormalizedGlyphStrokes } from '../../engine/handwritingRenderer';
import {
  analyzeHandwritingImageElement,
  createDemoSampleScanCanvas,
} from '../../engine/imageAnalyzer';
import { FontSpecimenCanvas } from '../shared/FontSpecimenCanvas';
import { SliderField } from '../shared/SliderField';
import { loadImageElement, readFileAsDataUrl } from '../../utils/fileHelpers';

const PAD_SIZE = 320;

export function TrainingView({ store }: { store: StudioStore }) {
  const customFonts = useMemo(() => store.fonts.filter((f) => f.isCustom), [store.fonts]);
  const selectedFont = useMemo(
    () => customFonts.find((f) => f.id === store.selectedCustomFontId) ?? customFonts[0] ?? null,
    [customFonts, store.selectedCustomFontId]
  );

  const [subTab, setSubTab] = useState<'draw' | 'scan' | 'coverage'>('draw');
  const [groupId, setGroupId] = useState<CharsetGroupId>('upper');
  const [activeChar, setActiveChar] = useState<string>('A');
  const [customCharInput, setCustomCharInput] = useState('');
  const [draftStrokes, setDraftStrokes] = useState<GlyphStroke[]>([]);
  const [brushWidth, setBrushWidth] = useState(1.1);
  const [showGhost, setShowGhost] = useState(true);
  const [previewSentence, setPreviewSentence] = useState('');

  // Create font modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEnName, setNewEnName] = useState('');
  const [newCategory, setNewCategory] = useState<FontCategory>('日常随笔');
  const [newBaseId, setNewBaseId] = useState(BUILTIN_FONTS[0].id);
  const [createError, setCreateError] = useState('');

  // Scan state
  const [scanResult, setScanResult] = useState<SampleAnalysisResult | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState('');

  const padRef = useRef<HTMLCanvasElement | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanFileRef = useRef<HTMLInputElement | null>(null);
  const drawingRef = useRef<GlyphStroke | null>(null);
  const lastTimeRef = useRef<number>(0);

  const isDark =
    store.settings.theme === 'dark' ||
    (store.settings.theme === 'system' &&
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark'));

  // Sync draft strokes when switching font or active char
  useEffect(() => {
    if (!selectedFont) {
      setDraftStrokes([]);
      return;
    }
    const existing = selectedFont.glyphs[activeChar];
    setDraftStrokes(existing ? JSON.parse(JSON.stringify(existing)) : []);
    setScanResult(selectedFont.sampleAnalysis ?? null);
  }, [selectedFont?.id, activeChar]);

  const activeGroup = useMemo(
    () => CHARSET_GROUPS.find((g) => g.id === groupId) ?? CHARSET_GROUPS[0],
    [groupId]
  );

  const coverage = useMemo(
    () => analyzeFontCoverage(selectedFont?.glyphs ?? {}),
    [selectedFont?.glyphs]
  );

  const isRunningThisFont =
    store.trainingTask?.status === 'running' && store.trainingTask.fontId === selectedFont?.id;

  // Render drawing pad
  const renderPad = useCallback(() => {
    const canvas = padRef.current;
    if (!canvas) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    canvas.width = PAD_SIZE * dpr;
    canvas.height = PAD_SIZE * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = isDark ? '#101318' : '#FFFFFF';
    ctx.fillRect(0, 0, PAD_SIZE, PAD_SIZE);

    // Outer frame & 米字格 guides
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(12.5, 12.5, PAD_SIZE - 25, PAD_SIZE - 25);

    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)';
    ctx.beginPath();
    ctx.moveTo(PAD_SIZE / 2 + 0.5, 12);
    ctx.lineTo(PAD_SIZE / 2 + 0.5, PAD_SIZE - 12);
    ctx.moveTo(12, PAD_SIZE / 2 + 0.5);
    ctx.lineTo(PAD_SIZE - 12, PAD_SIZE / 2 + 0.5);
    ctx.stroke();

    // Baseline guide (0.78)
    const baselineY = Math.round(PAD_SIZE * 0.78) + 0.5;
    ctx.strokeStyle = isDark ? 'rgba(59,147,255,0.28)' : 'rgba(0,102,204,0.24)';
    ctx.beginPath();
    ctx.moveTo(12, baselineY);
    ctx.lineTo(PAD_SIZE - 12, baselineY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ghost reference character
    if (showGhost && activeChar) {
      ctx.save();
      ctx.fillStyle = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.085)';
      ctx.font = `400 ${Math.round(PAD_SIZE * 0.62)}px "ZCOOL XiaoWei", "Noto Sans SC", "KaiTi", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(activeChar, PAD_SIZE / 2, PAD_SIZE * 0.5);
      ctx.restore();
    }

    const strokesToDraw = drawingRef.current
      ? [...draftStrokes, drawingRef.current]
      : draftStrokes;

    drawNormalizedGlyphStrokes(
      ctx,
      strokesToDraw,
      0,
      0,
      PAD_SIZE,
      PAD_SIZE,
      isDark ? '#F1F3F5' : '#111418',
      11
    );
    ctx.restore();
  }, [activeChar, draftStrokes, isDark, selectedFont?.cssFamily, showGhost]);

  useEffect(() => {
    renderPad();
  }, [renderPad, subTab]);

  // Draw scan analysis overlay when available
  useEffect(() => {
    const canvas = scanCanvasRef.current;
    if (!canvas || !scanResult || subTab !== 'scan') return;
    let alive = true;
    loadImageElement(scanResult.previewDataUrl)
      .then((img) => {
        if (!alive) return;
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        ctx.strokeStyle = '#0066CC';
        ctx.fillStyle = 'rgba(0, 102, 204, 0.08)';
        ctx.lineWidth = 1.5;
        for (const box of scanResult.boxes) {
          const x = box.x * canvas.width;
          const y = box.y * canvas.height;
          const w = box.w * canvas.width;
          const h = box.h * canvas.height;
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [scanResult, subTab]);

  const getPadPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(0.98, Math.max(0.02, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.min(0.98, Math.max(0.02, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handlePadDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = getPadPoint(e);
    lastTimeRef.current = performance.now();
    drawingRef.current = {
      widthFactor: brushWidth,
      points: [{ x: p.x, y: p.y, p: 0.9 }],
    };
    renderPad();
  };

  const handlePadMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const p = getPadPoint(e);
    const pts = drawingRef.current.points;
    const last = pts[pts.length - 1];
    const dist = Math.hypot(p.x - last.x, p.y - last.y);
    if (dist < 0.008) return;
    const now = performance.now();
    const dt = Math.max(6, now - lastTimeRef.current);
    const pressure = Math.min(1.38, Math.max(0.48, 1.15 - (dist / dt) * 65));
    pts.push({ x: p.x, y: p.y, p: pressure });
    lastTimeRef.current = now;
    renderPad();
  };

  const handlePadUp = () => {
    if (!drawingRef.current) return;
    const completed = drawingRef.current;
    drawingRef.current = null;
    setDraftStrokes((prev) => [...prev, completed]);
  };

  const handleSaveGlyphAndNext = () => {
    if (!selectedFont) return;
    if (draftStrokes.length === 0) {
      store.notify('请先在书写框中写下当前字符', 'error');
      return;
    }
    store.saveCustomGlyph(selectedFont.id, activeChar, draftStrokes);
    const idx = activeGroup.chars.indexOf(activeChar);
    if (idx !== -1 && idx + 1 < activeGroup.chars.length) {
      setActiveChar(activeGroup.chars[idx + 1]);
    }
    store.notify(`已保存字形「${activeChar}」`, 'success');
  };

  const handleClearGlyph = () => {
    setDraftStrokes([]);
    if (selectedFont) {
      store.saveCustomGlyph(selectedFont.id, activeChar, []);
    }
  };

  const handleCreateFont = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setCreateError('请输入专属字体名称');
      return;
    }
    setCreateError('');
    store.createCustomFont(newName.trim(), newEnName.trim() || 'MyScript', newCategory, newBaseId);
    setCreateOpen(false);
    setNewName('');
    setNewEnName('');
  };

  const handleScanUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedFont) return;
    setScanBusy(true);
    setScanError('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const img = await loadImageElement(dataUrl);
      const result = analyzeHandwritingImageElement(img, file.name);
      setScanResult(result);
      store.saveSampleAnalysis(selectedFont.id, result, false);
    } catch {
      setScanError('样本图片解析失败，请尝试清晰的 PNG 或 JPG 扫描件。');
    } finally {
      setScanBusy(false);
      e.target.value = '';
    }
  };

  const handleLoadDemoScan = () => {
    if (!selectedFont) return;
    setScanBusy(true);
    setScanError('');
    window.setTimeout(() => {
      try {
        const demoCanvas = createDemoSampleScanCanvas();
        const result = analyzeHandwritingImageElement(demoCanvas, '示例手写字迹扫描件.png');
        setScanResult(result);
        store.saveSampleAnalysis(selectedFont.id, result, false);
      } catch {
        setScanError('示例样本生成失败');
      } finally {
        setScanBusy(false);
      }
    }, 120);
  };

  return (
    <div className="max-w-[1200px] mx-auto space-y-6">
      {/* Top Font Model Selector Bar */}
      <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            {customFonts.map((f) => {
              const active = f.id === selectedFont?.id;
              const cnt = Object.keys(f.glyphs).length;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => store.setSelectedCustomFontId(f.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'border-[#0066CC] bg-[#0066CC]/[0.07] text-[#0058B3] dark:border-[#3B93FF] dark:bg-[#3B93FF]/15 dark:text-[#6EB0FF]'
                      : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  {f.name} · <span className="tabular-nums">{cnt}</span> 字
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setCreateError('');
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-dashed border-slate-300 dark:border-white/20 text-slate-700 dark:text-slate-200 hover:border-[#0066CC] hover:text-[#0066CC] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              新建专属字体
            </button>
          </div>

          {selectedFont && (
            <div className="flex items-center gap-2">
              {isRunningThisFont ? (
                <button
                  type="button"
                  onClick={store.cancelFontTraining}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                >
                  <Square className="w-3 h-3" />
                  取消训练
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => store.startFontTraining(selectedFont.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  开始训练字体
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  store.updateActiveTypography({ fontId: selectedFont.id });
                  store.setActivePage('editor');
                }}
                className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
              >
                在编辑器中使用
              </button>
              <button
                type="button"
                onClick={() => store.setActivePage('export')}
                aria-label="前往导出字体文件"
                className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <Download className="w-4 h-4" />
              </button>
              {customFonts.length > 1 && (
                <button
                  type="button"
                  aria-label={`删除字体 ${selectedFont.name}`}
                  onClick={() => store.deleteCustomFont(selectedFont.id)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Live Async Training Progress Bar */}
        {store.trainingTask && store.trainingTask.fontId === selectedFont?.id && (
          <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.06] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {store.trainingTask.stage}
              </span>
              <span className="font-mono tabular-nums text-[#0066CC] dark:text-[#6EB0FF]">
                {store.trainingTask.progress}%
              </span>
            </div>
            <progress
              className="studio-progress w-full"
              value={store.trainingTask.progress}
              max={100}
              aria-label="字体训练进度"
            />
          </div>
        )}

        {/* Summary Metrics & Live Specimen Preview */}
        {selectedFont && (
          <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.06] grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5 flex items-center gap-6">
              <div>
                <div className="text-xl font-semibold tabular-nums">
                  {coverage.totalCompleted}
                  <span className="text-xs font-normal text-slate-400">
                    /{coverage.totalTracked}
                  </span>
                </div>
                <div className="text-xs text-slate-500">已录入核心字形</div>
              </div>
              <div>
                <div className="text-xl font-semibold tabular-nums">{coverage.overallPercent}%</div>
                <div className="text-xs text-slate-500">字库覆盖率</div>
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {coverage.readinessLabel}
                </div>
                <div className="text-xs text-slate-500">完整度状态</div>
              </div>
            </div>
            <div className="lg:col-span-7 space-y-1.5">
              <label htmlFor="training-preview-input" className="sr-only">
                实时预览句子
              </label>
              <input
                id="training-preview-input"
                type="text"
                value={previewSentence}
                onChange={(e) => setPreviewSentence(e.target.value)}
                placeholder="输入句子预览当前专属字体（如：一二三十 ABC 2026）"
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] px-3 py-1.5 text-xs"
              />
              <FontSpecimenCanvas
                font={selectedFont}
                text={previewSentence || selectedFont.sampleLine}
                fontSize={28}
                width={580}
                height={56}
                isDark={isDark}
              />
            </div>
          </div>
        )}
      </section>

      {selectedFont ? (
        <>
          {/* Mode Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.06] w-fit">
            {(
              [
                ['draw', '触控与鼠标临摹'],
                ['scan', '上传字迹样本识别'],
                ['coverage', '完整性检测与参数'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  subTab === id
                    ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {subTab === 'draw' && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Drawing Pad */}
              <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      当前临摹字符：<span className="text-[#0066CC] dark:text-[#6EB0FF] text-base">{activeChar}</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      蓝色虚线为基线，支持鼠标、触控板与手写笔。
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={showGhost}
                      onChange={(e) => setShowGhost(e.target.checked)}
                    />
                    字帖底稿
                  </label>
                </div>

                <div className="flex justify-center">
                  <canvas
                    ref={padRef}
                    data-testid="glyph-pad"
                    data-active-char={activeChar}
                    data-stroke-count={draftStrokes.length}
                    onPointerDown={handlePadDown}
                    onPointerMove={handlePadMove}
                    onPointerUp={handlePadUp}
                    onPointerCancel={handlePadUp}
                    className="w-full max-w-[320px] aspect-square rounded-xl border border-slate-200 dark:border-white/10 touch-none cursor-crosshair block"
                  />
                </div>

                <SliderField
                  label="笔画粗细"
                  value={brushWidth}
                  min={0.6}
                  max={1.8}
                  step={0.1}
                  formatValue={(v) => `${v.toFixed(1)}×`}
                  onChange={setBrushWidth}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={draftStrokes.length === 0}
                    onClick={() => setDraftStrokes((s) => s.slice(0, -1))}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 disabled:opacity-40"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    撤销一笔
                  </button>
                  <button
                    type="button"
                    onClick={handleClearGlyph}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    清空重写
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveGlyphAndNext}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    保存字形并下一字
                  </button>
                </div>
              </div>

              {/* Character Grid */}
              <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {CHARSET_GROUPS.map((g) => {
                      const gc = coverage.groups.find((x) => x.id === g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setGroupId(g.id);
                            setActiveChar(g.chars[0]);
                          }}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                            groupId === g.id
                              ? 'bg-[#111418] text-white dark:bg-[#F1F3F5] dark:text-[#111418]'
                              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          {g.label} <span className="tabular-nums opacity-75">{gc?.completed ?? 0}/{g.chars.length}</span>
                        </button>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const first = Array.from(customCharInput.trim())[0];
                      if (first) {
                        setActiveChar(first);
                        setCustomCharInput('');
                      }
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <label htmlFor="custom-char-jump" className="sr-only">
                      录入任意单个字符
                    </label>
                    <input
                      id="custom-char-jump"
                      type="text"
                      maxLength={2}
                      value={customCharInput}
                      onChange={(e) => setCustomCharInput(e.target.value)}
                      placeholder="任意单字"
                      className="w-20 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-2 py-1 text-xs"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                    >
                      跳转
                    </button>
                  </form>
                </div>

                <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 gap-1.5">
                  {activeGroup.chars.map((ch) => {
                    const isSelected = ch === activeChar;
                    const isDone = Boolean(selectedFont.glyphs[ch]?.length);
                    return (
                      <button
                        key={ch}
                        type="button"
                        aria-label={`选择字符 ${ch}${isDone ? '（已录入）' : '（未录入）'}`}
                        aria-pressed={isSelected}
                        onClick={() => setActiveChar(ch)}
                        className={`relative h-11 rounded-lg border text-base font-medium transition-colors flex items-center justify-center ${
                          isSelected
                            ? 'border-[#0066CC] bg-[#0066CC]/10 text-[#0058B3] dark:border-[#3B93FF] dark:bg-[#3B93FF]/20 dark:text-[#7AB8FF]'
                            : isDone
                            ? 'border-emerald-500/40 bg-emerald-50/50 text-slate-900 dark:bg-emerald-950/25 dark:text-slate-100'
                            : 'border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        {ch}
                        {isDone && (
                          <Check
                            className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 absolute top-1 right-1"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {subTab === 'scan' && (
            <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-xl space-y-1">
                  <h2 className="text-sm font-semibold">手写字迹扫描件智能分析</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    在本地浏览器中直接对上传的纸面字迹进行二值化、连通域字形分割、倾斜投影角与笔迹粗细估算，无需将个人笔迹上传至外部服务器。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={scanFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleScanUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={scanBusy}
                    onClick={() => scanFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    上传字迹图片
                  </button>
                  <button
                    type="button"
                    disabled={scanBusy}
                    onClick={handleLoadDemoScan}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
                  >
                    <ScanLine className="w-3.5 h-3.5" />
                    载入示例手写扫描件
                  </button>
                </div>
              </div>

              {scanError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {scanError}
                </p>
              )}

              {scanBusy ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  正在分析像素轮廓与笔迹倾斜特征…
                </div>
              ) : scanResult ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-7 rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D1014]">
                    <canvas
                      ref={scanCanvasRef}
                      data-testid="scan-result-canvas"
                      className="w-full h-auto block"
                      role="img"
                      aria-label={`字迹识别结果，检测到 ${scanResult.detectedGlyphs} 个字形区域`}
                    />
                  </div>
                  <div className="lg:col-span-5 space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03]">
                        <div className="text-lg font-semibold tabular-nums">
                          {scanResult.detectedGlyphs}
                        </div>
                        <div className="text-xs text-slate-500">识别字形区域</div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03]">
                        <div className="text-lg font-semibold tabular-nums">
                          {scanResult.estimatedSlant}°
                        </div>
                        <div className="text-xs text-slate-500">主倾斜角度</div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03]">
                        <div className="text-lg font-semibold tabular-nums">
                          {scanResult.estimatedWeight}
                        </div>
                        <div className="text-xs text-slate-500">笔迹粗细系数</div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03]">
                        <div className="text-lg font-semibold tabular-nums">
                          {scanResult.baselineRegularity}%
                        </div>
                        <div className="text-xs text-slate-500">基线规整度</div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {scanResult.summary}
                    </p>

                    <div className="text-xs text-slate-500 space-y-1">
                      <div>
                        文件：{scanResult.fileName} · {scanResult.width}×{scanResult.height}
                      </div>
                      <div>
                        墨迹占比：{scanResult.inkDensity}% · 推荐风格：{scanResult.suggestedCategory}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => store.saveSampleAnalysis(selectedFont.id, scanResult, true)}
                      className="w-full px-4 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white"
                    >
                      将识别参数应用到「{selectedFont.name}」
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-12 rounded-lg border border-dashed border-slate-200 dark:border-white/10 text-center space-y-2">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    暂未上传手写样本图片
                  </p>
                  <p className="text-xs text-slate-400">
                    建议使用白纸黑字或蓝黑墨水拍摄，避免明显阴影；也可直接点击上方「载入示例手写扫描件」体验。
                  </p>
                </div>
              )}
            </section>
          )}

          {subTab === 'coverage' && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
                <h2 className="text-sm font-semibold">字库完整性检测报告</h2>
                <div className="space-y-3.5">
                  {coverage.groups.map((g) => (
                    <div key={g.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {g.label}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {g.completed}/{g.total} ({g.percent}%)
                        </span>
                      </div>
                      <progress
                        className="studio-progress w-full"
                        value={g.percent}
                        max={100}
                        aria-label={`${g.label} 覆盖率`}
                      />
                      {g.missingSample.length > 0 && (
                        <p className="text-[11px] text-slate-400">
                          待补充示例：{g.missingSample.join(' ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {coverage.warnings.length > 0 && (
                  <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.06] space-y-2">
                    <h3 className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      完整性建议
                    </h3>
                    <ul className="space-y-1.5">
                      {coverage.warnings.map((w, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400"
                        >
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
                <h2 className="text-sm font-semibold">默认笔迹参数微调</h2>
                <div className="space-y-3.5">
                  <SliderField
                    label="主倾斜角"
                    value={selectedFont.defaultParams.slant}
                    min={-14}
                    max={22}
                    unit="°"
                    onChange={(v) => store.updateFontParams(selectedFont.id, { slant: v })}
                  />
                  <SliderField
                    label="笔迹粗细"
                    value={selectedFont.defaultParams.strokeWeight}
                    min={0.7}
                    max={1.9}
                    step={0.04}
                    formatValue={(v) => v.toFixed(2)}
                    onChange={(v) => store.updateFontParams(selectedFont.id, { strokeWeight: v })}
                  />
                  <SliderField
                    label="自然随机度"
                    value={selectedFont.defaultParams.randomness}
                    min={0}
                    max={95}
                    unit="%"
                    onChange={(v) => store.updateFontParams(selectedFont.id, { randomness: v })}
                  />
                  <SliderField
                    label="字形宽高比"
                    value={selectedFont.defaultParams.aspectRatio}
                    min={0.8}
                    max={1.2}
                    step={0.02}
                    formatValue={(v) => v.toFixed(2)}
                    onChange={(v) => store.updateFontParams(selectedFont.id, { aspectRatio: v })}
                  />
                  <SliderField
                    label="基线波动"
                    value={selectedFont.defaultParams.baselineWave}
                    min={0}
                    max={80}
                    unit="%"
                    onChange={(v) => store.updateFontParams(selectedFont.id, { baselineWave: v })}
                  />
                  <SliderField
                    label="连笔牵丝强度"
                    value={selectedFont.defaultParams.connectStrength}
                    min={0}
                    max={90}
                    unit="%"
                    onChange={(v) =>
                      store.updateFontParams(selectedFont.id, { connectStrength: v })
                    }
                  />
                </div>
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] py-16 text-center space-y-3">
          <p className="text-sm font-medium">还没有专属字体模型</p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[#0066CC] text-white"
          >
            <Plus className="w-4 h-4" />
            新建专属字体
          </button>
        </div>
      )}

      {/* Create Custom Font Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-font-title"
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#171B22] border border-slate-200 dark:border-white/10 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="create-font-title" className="text-sm font-semibold">
                新建专属手写字体
              </h2>
              <button
                type="button"
                aria-label="关闭弹窗"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateFont} className="space-y-3.5" noValidate>
              <div className="space-y-1">
                <label htmlFor="new-font-name" className="block text-xs font-medium">
                  字体名称
                </label>
                <input
                  id="new-font-name"
                  type="text"
                  autoFocus
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (createError) setCreateError('');
                  }}
                  placeholder="例如：我的日常行楷"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="new-font-en" className="block text-xs font-medium">
                  英文家族名（用于导出 TTF / CSS）
                </label>
                <input
                  id="new-font-en"
                  type="text"
                  value={newEnName}
                  onChange={(e) => setNewEnName(e.target.value)}
                  placeholder="例如：MyDailyScript"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="new-font-cat" className="block text-xs font-medium">
                    风格分类
                  </label>
                  <select
                    id="new-font-cat"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as FontCategory)}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1E25] px-2.5 py-2 text-xs"
                  >
                    {FONT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="new-font-base" className="block text-xs font-medium">
                    补全基础模型
                  </label>
                  <select
                    id="new-font-base"
                    value={newBaseId}
                    onChange={(e) => setNewBaseId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1E25] px-2.5 py-2 text-xs"
                  >
                    {BUILTIN_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {createError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {createError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white"
                >
                  确认创建
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
