import { ArrowRight, Copy, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { StudioStore } from '../../store/useStudioStore';
import { ASSET_HERO_DESK, PAPER_TEMPLATES } from '../../data/catalog';
import { PaperPreviewCanvas } from '../shared/PaperPreviewCanvas';
import { FontSpecimenCanvas } from '../shared/FontSpecimenCanvas';
import { formatRelativeTime } from '../../utils/fileHelpers';
import { analyzeFontCoverage } from '../../engine/coverage';
import { countReadableStats } from '../../engine/layoutEngine';

export function HomeView({ store }: { store: StudioStore }) {
  const isDark =
    store.settings.theme === 'dark' ||
    (store.settings.theme === 'system' &&
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark'));

  const customFonts = store.fonts.filter((f) => f.isCustom);
  const featuredFonts = store.fonts.filter((f) => f.isFavorite).slice(0, 3);

  return (
    <div className="max-w-[1200px] mx-auto space-y-8">
      {/* Hero Bento Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-[#E8ECEF] dark:bg-[#161A20] min-h-[260px] flex flex-col justify-between p-6 sm:p-8">
          <img
            src={ASSET_HERO_DESK}
            alt="桌面钢笔、空白棉纸与钴蓝墨水"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right opacity-95 dark:opacity-35 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#F4F6F8]/95 via-[#F4F6F8]/72 to-transparent dark:from-[#12151A]/95 dark:via-[#12151A]/80 dark:to-[#12151A]/25 pointer-events-none" />

          <div className="relative z-10 max-w-lg space-y-3">
            <h2 className="text-2xl sm:text-[32px] font-semibold tracking-tight leading-[1.2] text-slate-900 dark:text-white">
              把日常文字，
              <br />
              写成有温度的手写稿
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              内置多风格中英文手写字库与自然微扰动排版引擎，支持采集个人笔迹训练专属字体，一键导出高清图像、PDF 及可安装字体文件。
            </p>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-3 pt-6">
            <button
              type="button"
              onClick={() => store.createProject()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              开始手写创作
            </button>
            <button
              type="button"
              onClick={() => store.setActivePage('training')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium bg-white/90 hover:bg-white dark:bg-white/10 dark:hover:bg-white/15 text-slate-900 dark:text-slate-100 border border-slate-200/90 dark:border-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              训练专属字体
            </button>
          </div>
        </div>

        {/* Right Bento Card: Continue Active Project / Custom Font Summary */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                工作区概览
              </h3>
              <button
                type="button"
                onClick={() => store.openProject(store.activeProject.id)}
                className="text-xs font-medium text-[#0066CC] dark:text-[#6EB0FF] hover:underline whitespace-nowrap"
              >
                继续编辑
              </button>
            </div>

            <div className="grid grid-cols-3 divide-x divide-slate-200/80 dark:divide-white/[0.08] py-1">
              <div className="pr-3">
                <div className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                  {store.projects.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">手写项目</div>
              </div>
              <div className="px-3">
                <div className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                  {customFonts.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">专属字体</div>
              </div>
              <div className="pl-3">
                <div className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                  {store.fonts.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">可用字库</div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200/70 dark:border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {customFonts[0]?.name ?? '尚未创建专属字体'}
              </span>
              {customFonts[0] && (
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {Object.keys(customFonts[0].glyphs).length} 字形
                </span>
              )}
            </div>
            {customFonts[0] ? (
              <>
                <progress
                  className="studio-progress w-full"
                  value={analyzeFontCoverage(customFonts[0].glyphs).overallPercent}
                  max={100}
                  aria-label="专属字体采集进度"
                />
                <button
                  type="button"
                  onClick={() => {
                    store.setSelectedCustomFontId(customFonts[0].id);
                    store.setActivePage('training');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white pt-1"
                >
                  继续补充笔迹样本
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => store.setActivePage('training')}
                className="text-xs font-medium text-[#0066CC] dark:text-[#6EB0FF] hover:underline"
              >
                前往创建第一套个人字体
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Recent Projects */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            最近项目
          </h3>
          <button
            type="button"
            onClick={() => store.setActivePage('collab')}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white whitespace-nowrap"
          >
            管理全部项目
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {store.projects.slice(0, 6).map((project) => {
            const font =
              store.fonts.find((f) => f.id === project.typography.fontId) ?? store.fonts[0];
            const stats = countReadableStats(project.text);
            return (
              <article
                key={project.id}
                className="group rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] overflow-hidden flex flex-col transition-colors hover:border-slate-300 dark:hover:border-white/20"
              >
                <button
                  type="button"
                  aria-label={`打开项目 ${project.title}`}
                  onClick={() => store.openProject(project.id)}
                  className="block w-full aspect-[4/3] bg-[#ECEFF3] dark:bg-[#0B0D10] overflow-hidden p-4 text-left"
                >
                  <div className="w-full h-full overflow-hidden rounded shadow-sm bg-white transition-transform duration-200 group-hover:scale-[1.015]">
                    <PaperPreviewCanvas
                      project={project}
                      font={font}
                      scale={0.48}
                      className="w-full h-auto block"
                    />
                  </div>
                </button>
                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => store.openProject(project.id)}
                      className="block text-sm font-semibold text-slate-900 dark:text-slate-100 truncate hover:text-[#0066CC] dark:hover:text-[#6EB0FF] text-left w-full"
                    >
                      {project.title}
                    </button>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5 truncate">
                      <span>{font.name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{stats.nonSpace} 字</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(project.updatedAt)}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`复制项目 ${project.title}`}
                      onClick={() => store.duplicateProject(project.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-white/[0.06]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`删除项目 ${project.title}`}
                      onClick={() => store.deleteProject(project.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Bottom Split: Favorite Fonts & Quick Templates */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">常用收藏字体</h3>
            <button
              type="button"
              onClick={() => store.setActivePage('fonts')}
              className="text-xs font-medium text-[#0066CC] dark:text-[#6EB0FF] hover:underline"
            >
              浏览全部字库
            </button>
          </div>
          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
            {featuredFonts.map((font) => (
              <div key={font.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-900 dark:text-slate-100 text-[13px]">
                      {font.name}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{font.category}</span>
                  </div>
                  <div className="mt-1 max-w-md overflow-hidden">
                    <FontSpecimenCanvas
                      font={font}
                      fontSize={24}
                      width={400}
                      height={50}
                      isDark={isDark}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    store.updateActiveTypography({
                      fontId: font.id,
                      slant: font.defaultParams.slant,
                      strokeWeight: font.defaultParams.strokeWeight,
                      randomness: font.defaultParams.randomness,
                    });
                    store.setActivePage('editor');
                  }}
                  className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                >
                  使用
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">从纸张模板开始</h3>
            <button
              type="button"
              onClick={() => store.setActivePage('templates')}
              className="text-xs font-medium text-[#0066CC] dark:text-[#6EB0FF] hover:underline"
            >
              全部模板
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {PAPER_TEMPLATES.slice(1, 5).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() =>
                  store.createProject({
                    title: `${tpl.name}新作`,
                    templateId: tpl.id,
                  })
                }
                className="p-3 rounded-lg border border-slate-200/80 dark:border-white/[0.08] hover:border-[#0066CC]/60 dark:hover:border-[#3B93FF]/60 hover:bg-slate-50/70 dark:hover:bg-white/[0.03] text-left transition-colors"
              >
                <div className="text-[13px] font-medium text-slate-900 dark:text-slate-100">
                  {tpl.name}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                  {tpl.description}
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
