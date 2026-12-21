import { useMemo, useState } from 'react';
import { Heart, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { FontCategory, HandwritingFont } from '../../types';
import type { StudioStore } from '../../store/useStudioStore';
import { FONT_CATEGORIES } from '../../data/catalog';
import { FontSpecimenCanvas } from '../shared/FontSpecimenCanvas';
import { SliderField } from '../shared/SliderField';

type FilterKey = 'all' | 'custom' | 'favorites' | FontCategory;

export function FontLibraryView({ store }: { store: StudioStore }) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [previewSize, setPreviewSize] = useState(29);
  const [tuningFontId, setTuningFontId] = useState<string | null>(null);

  const isDark =
    store.settings.theme === 'dark' ||
    (store.settings.theme === 'system' &&
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark'));

  const filteredFonts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return store.fonts.filter((f) => {
      if (filter === 'custom' && !f.isCustom) return false;
      if (filter === 'favorites' && !f.isFavorite) return false;
      if (
        filter !== 'all' &&
        filter !== 'custom' &&
        filter !== 'favorites' &&
        f.category !== filter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.englishName.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q)
      );
    });
  }, [filter, query, store.fonts]);

  const applyFont = (font: HandwritingFont) => {
    store.updateActiveTypography({
      fontId: font.id,
      slant: font.defaultParams.slant,
      strokeWeight: font.defaultParams.strokeWeight,
      randomness: font.defaultParams.randomness,
      letterSpacing: font.defaultParams.letterSpacing,
      lineHeight: font.defaultParams.lineHeight,
    });
    store.notify(`已应用字体「${font.name}」`, 'success');
    store.setActivePage('editor');
  };

  const tabs: { id: FilterKey; label: string }[] = [
    { id: 'all', label: '全部' },
    ...FONT_CATEGORIES.map((c) => ({ id: c as FilterKey, label: c })),
    { id: 'custom', label: '我的字体' },
    { id: 'favorites', label: '已收藏' },
  ];

  return (
    <div className="max-w-[1200px] mx-auto space-y-6">
      {/* Live Preview & Search Bar */}
      <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-6 relative">
            <label htmlFor="font-specimen-input" className="sr-only">
              输入实时预览文字
            </label>
            <input
              id="font-specimen-input"
              type="text"
              value={previewText}
              onChange={(e) => setPreviewText(e.target.value)}
              placeholder="输入任意中英文句子，实时预览所有手写字库效果…"
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
          <div className="md:col-span-3 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="font-search-input" className="sr-only">
              搜索字体名称
            </label>
            <input
              id="font-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索字体或风格"
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-3 flex items-center gap-3">
            <label
              htmlFor="font-preview-size"
              className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              字号
            </label>
            <input
              id="font-preview-size"
              type="range"
              min={20}
              max={40}
              value={previewSize}
              onChange={(e) => setPreviewSize(Number(e.target.value))}
              className="studio-slider flex-1"
            />
            <span className="font-mono text-xs text-slate-500 tabular-nums w-8 text-right">
              {previewSize}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                filter === tab.id
                  ? 'bg-[#111418] text-white dark:bg-[#F1F3F5] dark:text-[#111418]'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* Font Specimen Grid */}
      {filteredFonts.length === 0 ? (
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] py-14 px-6 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
            没有找到符合条件的字体
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            尝试切换分类筛选，或前往字体训练中心创建一套属于你的手写字体。
          </p>
          <div className="pt-1 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setQuery('');
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10"
            >
              重置筛选
            </button>
            <button
              type="button"
              onClick={() => store.setActivePage('training')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0066CC] text-white"
            >
              <Sparkles className="w-3.5 h-3.5" />
              创建专属字体
            </button>
          </div>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredFonts.map((font) => {
            const isActive = store.activeProject.typography.fontId === font.id;
            const isTuning = tuningFontId === font.id;
            return (
              <article
                key={font.id}
                className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {font.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{font.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{font.isCustom ? `专属字体（${Object.keys(font.glyphs).length} 字形）` : font.englishName}</span>
                        {isActive && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#0066CC] dark:text-[#6EB0FF] font-medium">
                              当前使用中
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`微调 ${font.name} 默认参数`}
                        aria-expanded={isTuning}
                        onClick={() => setTuningFontId(isTuning ? null : font.id)}
                        className={`p-1.5 rounded-md transition-colors ${
                          isTuning
                            ? 'bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-white'
                            : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                        }`}
                      >
                        <SlidersHorizontal className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={font.isFavorite ? `取消收藏 ${font.name}` : `收藏 ${font.name}`}
                        aria-pressed={font.isFavorite}
                        onClick={() => store.toggleFavoriteFont(font.id)}
                        className={`p-1.5 rounded-md transition-colors ${
                          font.isFavorite
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400 hover:text-rose-500'
                        }`}
                      >
                        <Heart className="w-4 h-4" fill={font.isFavorite ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  </div>

                  <div className="py-1 overflow-hidden">
                    <FontSpecimenCanvas
                      font={font}
                      text={previewText || font.sampleLine}
                      fontSize={previewSize}
                      width={520}
                      height={76}
                      isDark={isDark}
                    />
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {font.description}
                  </p>

                  {isTuning && (
                    <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.06] grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <SliderField
                        label="默认倾斜"
                        value={font.defaultParams.slant}
                        min={-12}
                        max={20}
                        unit="°"
                        onChange={(v) => store.updateFontParams(font.id, { slant: v })}
                      />
                      <SliderField
                        label="默认粗细"
                        value={font.defaultParams.strokeWeight}
                        min={0.7}
                        max={1.8}
                        step={0.05}
                        formatValue={(v) => v.toFixed(2)}
                        onChange={(v) => store.updateFontParams(font.id, { strokeWeight: v })}
                      />
                      <SliderField
                        label="默认随机度"
                        value={font.defaultParams.randomness}
                        min={0}
                        max={90}
                        unit="%"
                        onChange={(v) => store.updateFontParams(font.id, { randomness: v })}
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200/60 dark:border-white/[0.06]">
                  <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                    v{font.version ?? '1.0'} · 倾斜 {font.defaultParams.slant}°
                  </span>
                  <div className="flex items-center gap-2">
                    {font.isCustom && (
                      <button
                        type="button"
                        onClick={() => {
                          store.setSelectedCustomFontId(font.id);
                          store.setActivePage('training');
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
                      >
                        继续训练
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => applyFont(font)}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white whitespace-nowrap"
                    >
                      立即使用
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
