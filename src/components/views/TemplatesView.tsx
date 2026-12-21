import { useMemo, useRef, useState } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import type { PaperTemplateId, ProjectDocument } from '../../types';
import type { StudioStore } from '../../store/useStudioStore';
import { PAPER_TEMPLATES } from '../../data/catalog';
import { PaperPreviewCanvas } from '../shared/PaperPreviewCanvas';
import { readFileAsDataUrl } from '../../utils/fileHelpers';

type TplFilter = '全部' | '基础书写' | '学习笔记' | '书信典雅' | '自定义';

export function TemplatesView({ store }: { store: StudioStore }) {
  const [filter, setFilter] = useState<TplFilter>('全部');
  const [modalOpen, setModalOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplDataUrl, setTplDataUrl] = useState('');
  const [tplFileName, setTplFileName] = useState('');
  const [tplError, setTplError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const previewBase: ProjectDocument = useMemo(
    () => ({
      ...store.activeProject,
      paperSize: 'a5',
      orientation: 'portrait',
      text: '见字如晤\n\n清风拂纸，落笔从容。\nHandWrite Studio 2026',
      extraBlocks: [],
      freehandStrokes: [],
      typography: {
        ...store.activeProject.typography,
        fontSize: 22,
        lineHeight: 2.0,
        marginX: 54,
        marginY: 72,
      },
    }),
    [store.activeProject]
  );

  const visibleBuiltins = useMemo(() => {
    if (filter === '自定义') return [];
    if (filter === '全部') return PAPER_TEMPLATES;
    return PAPER_TEMPLATES.filter((t) => t.category === filter);
  }, [filter]);

  const showCustom = filter === '全部' || filter === '自定义';

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await readFileAsDataUrl(file);
      setTplDataUrl(url);
      setTplFileName(file.name);
      if (!tplName.trim()) setTplName(file.name.replace(/\.[^.]+$/, ''));
      setTplError('');
    } catch {
      setTplError('图片读取失败，请重新选择');
    } finally {
      e.target.value = '';
    }
  };

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim()) {
      setTplError('请输入模板名称');
      return;
    }
    if (!tplDataUrl) {
      setTplError('请上传一张背景图片');
      return;
    }
    store.addCustomTemplate({
      name: tplName.trim(),
      background: {
        dataUrl: tplDataUrl,
        name: tplFileName || 'custom-bg.png',
        opacity: 92,
        scale: 100,
        offsetX: 0,
        offsetY: 0,
        fit: 'cover',
      },
    });
    setModalOpen(false);
    setTplName('');
    setTplDataUrl('');
    setTplFileName('');
    setTplError('');
  };

  const applyBuiltin = (id: PaperTemplateId, tint: string, asNew: boolean, name: string) => {
    if (asNew) {
      store.createProject({ title: `${name}文稿`, templateId: id });
      return;
    }
    store.updateActiveProject((p) => ({
      ...p,
      templateId: id,
      paperTint: tint,
      backgroundImage: undefined,
    }));
    store.notify(`已应用纸张模板「${name}」`, 'success');
    store.setActivePage('editor');
  };

  return (
    <div className="max-w-[1200px] mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto">
          {(['全部', '基础书写', '学习笔记', '书信典雅', '自定义'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                filter === cat
                  ? 'bg-[#111418] text-white dark:bg-[#F1F3F5] dark:text-[#111418]'
                  : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-white/[0.06]'
              }`}
            >
              {cat}
              {cat === '自定义' && store.customTemplates.length > 0
                ? ` (${store.customTemplates.length})`
                : ''}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white whitespace-nowrap shrink-0"
        >
          <ImagePlus className="w-4 h-4" />
          上传自定义纸张
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {visibleBuiltins.map((tpl) => {
          const mockDoc: ProjectDocument = {
            ...previewBase,
            templateId: tpl.id,
            paperTint: tpl.defaultTint,
            backgroundImage: undefined,
          };
          const active = store.activeProject.templateId === tpl.id;
          return (
            <article
              key={tpl.id}
              className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] overflow-hidden flex flex-col"
            >
              <div className="aspect-[3/4] bg-[#ECEFF3] dark:bg-[#0B0D10] p-4 flex items-center justify-center overflow-hidden">
                <div className="w-full h-full overflow-hidden rounded shadow-sm bg-white">
                  <PaperPreviewCanvas project={mockDoc} font={store.activeFont} scale={0.42} />
                </div>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {tpl.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                    <span>{tpl.category}</span>
                    {active && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#0066CC] dark:text-[#6EB0FF]">当前模板</span>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                    {tpl.description}
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => applyBuiltin(tpl.id, tpl.defaultTint, false, tpl.name)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white whitespace-nowrap"
                  >
                    应用
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBuiltin(tpl.id, tpl.defaultTint, true, tpl.name)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    新建稿件
                  </button>
                </div>
              </div>
            </article>
          );
        })}

        {showCustom &&
          store.customTemplates.map((tpl) => {
            const mockDoc: ProjectDocument = {
              ...previewBase,
              templateId: 'custom',
              backgroundImage: tpl.background,
            };
            return (
              <article
                key={tpl.id}
                className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] overflow-hidden flex flex-col"
              >
                <div className="aspect-[3/4] bg-[#ECEFF3] dark:bg-[#0B0D10] p-4 overflow-hidden">
                  <div className="w-full h-full overflow-hidden rounded shadow-sm bg-white">
                    <PaperPreviewCanvas project={mockDoc} font={store.activeFont} scale={0.42} />
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold truncate">{tpl.name}</h2>
                      <p className="text-xs text-slate-500 mt-0.5">自定义背景</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`删除自定义模板 ${tpl.name}`}
                      onClick={() => store.deleteCustomTemplate(tpl.id)}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      store.updateActiveProject((p) => ({
                        ...p,
                        templateId: 'custom',
                        backgroundImage: { ...tpl.background },
                      }));
                      store.notify(`已应用自定义模板「${tpl.name}」`, 'success');
                      store.setActivePage('editor');
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white"
                  >
                    应用到当前项目
                  </button>
                </div>
              </article>
            );
          })}
      </div>

      {filter === '自定义' && store.customTemplates.length === 0 && (
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] py-14 text-center space-y-3">
          <p className="text-sm font-medium">尚未保存自定义纸张模板</p>
          <p className="text-xs text-slate-500">上传企业信头纸、插画底图或扫描纸纹即可反复使用。</p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0066CC] text-white"
          >
            <ImagePlus className="w-4 h-4" />
            上传第一张纸张
          </button>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="custom-tpl-title"
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#171B22] border border-slate-200 dark:border-white/10 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="custom-tpl-title" className="text-sm font-semibold">
                上传自定义纸张模板
              </h2>
              <button
                type="button"
                aria-label="关闭弹窗"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTemplate} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="custom-tpl-name" className="block text-xs font-medium">
                  模板名称
                </label>
                <input
                  id="custom-tpl-name"
                  type="text"
                  value={tplName}
                  onChange={(e) => {
                    setTplName(e.target.value);
                    if (tplError) setTplError('');
                  }}
                  placeholder="例如：工作室抬头信纸"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFilePick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full py-6 rounded-lg border border-dashed border-slate-300 dark:border-white/20 text-xs text-slate-600 dark:text-slate-300 hover:border-[#0066CC] flex flex-col items-center gap-2"
                >
                  <ImagePlus className="w-5 h-5 text-slate-400" />
                  <span>{tplFileName ? `已选择：${tplFileName}` : '点击选择 PNG / JPG 背景图片'}</span>
                </button>
                {tplDataUrl && (
                  <img
                    src={tplDataUrl}
                    alt="自定义纸张预览"
                    className="w-full max-h-40 object-contain rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50"
                  />
                )}
              </div>
              {tplError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {tplError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white"
                >
                  保存模板
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
