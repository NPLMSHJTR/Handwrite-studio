import { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Check, Copy, Download, FileCode2, FileImage, Type } from 'lucide-react';
import type { StudioStore } from '../../store/useStudioStore';
import {
  computeProjectPages,
  exportPageToSvg,
  renderProjectPage,
} from '../../engine/handwritingRenderer';
import { getPaperSize } from '../../engine/layoutEngine';
import {
  buildFontBinary,
  formatBytes,
  generateFontFaceCss,
} from '../../engine/fontExporter';
import { PaperPreviewCanvas, getVintagePaperImage } from '../shared/PaperPreviewCanvas';
import { FontSpecimenCanvas } from '../shared/FontSpecimenCanvas';
import { SliderField } from '../shared/SliderField';
import {
  copyTextToClipboard,
  downloadBlob,
  formatRelativeTime,
  loadImageElement,
  sanitizeFileName,
} from '../../utils/fileHelpers';

type DocFormat = 'png' | 'jpg' | 'svg' | 'pdf';
type FontFormat = 'ttf' | 'otf' | 'woff' | 'web-kit';

export function ExportView({ store }: { store: StudioStore }) {
  const { activeProject: project, activeFont } = store;

  const [scope, setScope] = useState<'document' | 'font'>('document');

  // Document export state
  const [docFormat, setDocFormat] = useState<DocFormat>('png');
  const [scale, setScale] = useState<1 | 2 | 3>(2);
  const [jpgQuality, setJpgQuality] = useState(92);
  const [transparentBg, setTransparentBg] = useState(false);
  const [exportAllPages, setExportAllPages] = useState(true);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  // Font export state
  const defaultExportFontId =
    store.fonts.find((f) => f.isCustom)?.id ?? activeFont.id;
  const [fontId, setFontId] = useState<string>(defaultExportFontId);
  const selectedFont = useMemo(
    () => store.fonts.find((f) => f.id === fontId) ?? store.fonts[0],
    [fontId, store.fonts]
  );
  const [fontFormat, setFontFormat] = useState<FontFormat>('ttf');
  const [familyName, setFamilyName] = useState(selectedFont.englishName || 'HandWriteCustom');
  const [designer, setDesigner] = useState(store.settings.displayName);
  const [version, setVersion] = useState(selectedFont.version || '1.0');
  const [includeStarterLatin, setIncludeStarterLatin] = useState(true);
  const [copiedCss, setCopiedCss] = useState(false);

  const isDark =
    store.settings.theme === 'dark' ||
    (store.settings.theme === 'system' &&
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark'));

  const paperDims = useMemo(
    () => getPaperSize(project.paperSize, project.orientation),
    [project.paperSize, project.orientation]
  );
  const pages = useMemo(
    () => computeProjectPages(project, activeFont),
    [project, activeFont]
  );

  const cssSnippet = useMemo(
    () => generateFontFaceCss(familyName, familyName, fontFormat === 'web-kit'),
    [familyName, fontFormat]
  );

  const handleSelectFont = (id: string) => {
    setFontId(id);
    const f = store.fonts.find((x) => x.id === id);
    if (f) {
      setFamilyName(f.englishName || 'HandWriteCustom');
      setVersion(f.version || '1.0');
    }
  };

  const handleExportDocument = async () => {
    setExportBusy(true);
    setExportProgress(12);
    try {
      const vintageImg = project.templateId === 'vintage' ? await getVintagePaperImage() : null;
      const bgImg = project.backgroundImage?.dataUrl
        ? await loadImageElement(project.backgroundImage.dataUrl).catch(() => null)
        : null;
      const baseName = sanitizeFileName(project.title, 'handwrite');
      const targetPages =
        docFormat === 'pdf' && exportAllPages ? pages.map((p) => p.pageIndex) : [0];

      if (docFormat === 'svg') {
        const svg = exportPageToSvg(project, activeFont, 0, transparentBg);
        const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        const fileName = `${baseName}.svg`;
        setExportProgress(90);
        downloadBlob(blob, fileName);
        store.addExportRecord({
          fileName,
          kind: 'image',
          format: 'SVG',
          detail: `${paperDims.width}×${paperDims.height} 矢量`,
          sizeBytes: blob.size,
        });
        store.notify(`已导出 ${fileName}`, 'success');
        return;
      }

      const offscreen = document.createElement('canvas');

      if (docFormat === 'pdf') {
        const orient = project.orientation === 'landscape' ? 'l' : 'p';
        const pdf = new jsPDF({
          orientation: orient,
          unit: 'px',
          format: [paperDims.width, paperDims.height],
          hotfixes: ['px_scaling'],
        });
        for (let i = 0; i < targetPages.length; i++) {
          const pIdx = targetPages[i];
          if (i > 0) pdf.addPage([paperDims.width, paperDims.height], orient);
          renderProjectPage(offscreen, {
            project,
            font: activeFont,
            pageIndex: pIdx,
            scale,
            transparentBg: false,
            vintageImageElement: vintageImg,
            bgImageElement: bgImg,
          });
          const dataUrl = offscreen.toDataURL('image/jpeg', jpgQuality / 100);
          pdf.addImage(dataUrl, 'JPEG', 0, 0, paperDims.width, paperDims.height);
          setExportProgress(Math.round(((i + 1) / targetPages.length) * 88));
        }
        const pdfBlob = pdf.output('blob');
        const fileName = `${baseName}.pdf`;
        downloadBlob(pdfBlob, fileName);
        store.addExportRecord({
          fileName,
          kind: 'pdf',
          format: 'PDF',
          detail: `${targetPages.length} 页 · ${scale}x`,
          sizeBytes: pdfBlob.size,
        });
        store.notify(`已导出 ${fileName}`, 'success');
        return;
      }

      // PNG or JPG
      renderProjectPage(offscreen, {
        project,
        font: activeFont,
        pageIndex: 0,
        scale,
        transparentBg: docFormat === 'png' && transparentBg,
        vintageImageElement: vintageImg,
        bgImageElement: bgImg,
      });
      setExportProgress(75);
      const mime = docFormat === 'jpg' ? 'image/jpeg' : 'image/png';
      const blob = await new Promise<Blob>((resolve, reject) => {
        offscreen.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('生成图像失败'))),
          mime,
          docFormat === 'jpg' ? jpgQuality / 100 : undefined
        );
      });
      const fileName = `${baseName}.${docFormat}`;
      downloadBlob(blob, fileName);
      store.addExportRecord({
        fileName,
        kind: 'image',
        format: docFormat.toUpperCase(),
        detail: `${offscreen.width}×${offscreen.height} px`,
        sizeBytes: blob.size,
      });
      store.notify(`已导出 ${fileName}`, 'success');
    } catch {
      store.notify('导出失败，请降低分辨率或检查自定义背景图后重试', 'error');
    } finally {
      setExportProgress(100);
      window.setTimeout(() => {
        setExportBusy(false);
        setExportProgress(0);
      }, 260);
    }
  };

  const handleCopyImage = async () => {
    try {
      const offscreen = document.createElement('canvas');
      const vintageImg = project.templateId === 'vintage' ? await getVintagePaperImage() : null;
      renderProjectPage(offscreen, {
        project,
        font: activeFont,
        pageIndex: 0,
        scale: 2,
        vintageImageElement: vintageImg,
      });
      const blob = await new Promise<Blob | null>((resolve) =>
        offscreen.toBlob((b) => resolve(b), 'image/png')
      );
      if (blob && navigator.clipboard && 'write' in navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        store.notify('已复制高清 PNG 到剪贴板', 'success');
      } else {
        store.notify('当前浏览器不支持直接写入图像剪贴板，请使用导出下载', 'info');
      }
    } catch {
      store.notify('剪贴板写入受限，请直接点击导出下载', 'info');
    }
  };

  const handleExportFont = () => {
    setExportBusy(true);
    try {
      const safeBase = sanitizeFileName(familyName || selectedFont.englishName || 'HandWrite');
      const actualFormat = fontFormat === 'web-kit' ? 'woff' : fontFormat;
      const artifact = buildFontBinary(selectedFont, {
        familyName: familyName.trim() || selectedFont.englishName,
        styleName: 'Regular',
        designer: designer.trim() || store.settings.displayName,
        version: version.trim() || '1.0',
        format: actualFormat,
        includeStarterLatin,
      });
      const blob = new Blob([new Uint8Array(artifact.bytes)], { type: artifact.mimeType });
      const fileName = `${safeBase}.${artifact.extension}`;
      downloadBlob(blob, fileName);

      if (fontFormat === 'web-kit') {
        const cssBlob = new Blob([cssSnippet], { type: 'text/css;charset=utf-8' });
        downloadBlob(cssBlob, `${safeBase.toLowerCase()}.css`);
      }

      store.addExportRecord({
        fileName: fontFormat === 'web-kit' ? `${fileName} + CSS` : fileName,
        kind: 'font',
        format: fontFormat === 'web-kit' ? 'WOFF+CSS' : artifact.extension.toUpperCase(),
        detail: `${artifact.glyphCount} 字形（含 ${artifact.customGlyphCount} 手绘）`,
        sizeBytes: blob.size,
      });
      store.notify(
        fontFormat === 'web-kit'
          ? `已导出 WOFF 网页字体与 CSS 配置文件`
          : `已生成并下载字体文件 ${fileName}`,
        'success'
      );
    } catch {
      store.notify('字体文件打包失败，请检查英文家族名后重试', 'error');
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto space-y-6">
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.06] w-fit">
        <button
          type="button"
          onClick={() => setScope('document')}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
            scope === 'document'
              ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <FileImage className="w-3.5 h-3.5" />
          图像与 PDF 导出
        </button>
        <button
          type="button"
          onClick={() => setScope('font')}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
            scope === 'font'
              ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Type className="w-3.5 h-3.5" />
          字体文件与网页包
        </button>
      </div>

      {scope === 'document' ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Preview */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                当前项目：{project.title}
              </span>
              <span className="font-mono tabular-nums">
                {paperDims.width * (docFormat === 'svg' ? 1 : scale)} ×{' '}
                {paperDims.height * (docFormat === 'svg' ? 1 : scale)} px · 共 {pages.length} 页
              </span>
            </div>
            <div className="workbench-stage rounded-lg p-6 flex items-center justify-center max-h-[540px] overflow-auto">
              <div className="w-full max-w-[360px] shadow-md bg-white">
                <PaperPreviewCanvas
                  project={project}
                  font={activeFont}
                  scale={0.75}
                  transparentBg={(docFormat === 'png' || docFormat === 'svg') && transparentBg}
                />
              </div>
            </div>
          </div>

          {/* Options */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-5">
            <h2 className="text-sm font-semibold">导出格式与参数</h2>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['png', 'PNG 图片', '无损清晰，支持透明背景'],
                  ['jpg', 'JPG 图片', '体积小巧，适合社交分享'],
                  ['svg', 'SVG 矢量', '无限缩放，适合设计软件'],
                  ['pdf', 'PDF 文档', '支持多页排版与直接打印'],
                ] as const
              ).map(([id, label, desc]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDocFormat(id)}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    docFormat === id
                      ? 'border-[#0066CC] bg-[#0066CC]/[0.06] dark:border-[#3B93FF] dark:bg-[#3B93FF]/15'
                      : 'border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {label}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{desc}</div>
                </button>
              ))}
            </div>

            {docFormat !== 'svg' && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  导出清晰度倍率
                </div>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
                  {(
                    [
                      [1, '1x 标准'],
                      [2, '2x 高清'],
                      [3, '3x 印刷级'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setScale(val)}
                      className={`py-1.5 rounded-md text-xs font-medium ${
                        scale === val
                          ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(docFormat === 'jpg' || docFormat === 'pdf') && (
              <SliderField
                label="图像压缩质量"
                value={jpgQuality}
                min={60}
                max={100}
                unit="%"
                onChange={setJpgQuality}
              />
            )}

            {(docFormat === 'png' || docFormat === 'svg') && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={transparentBg}
                  onChange={(e) => setTransparentBg(e.target.checked)}
                />
                移除纸张底色，导出透明背景字迹
              </label>
            )}

            {docFormat === 'pdf' && pages.length > 1 && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportAllPages}
                  onChange={(e) => setExportAllPages(e.target.checked)}
                />
                导出全部 {pages.length} 页（取消则仅导出第 1 页）
              </label>
            )}

            {exportBusy && (
              <progress
                className="studio-progress w-full"
                value={exportProgress}
                max={100}
                aria-label="导出进度"
              />
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                disabled={exportBusy}
                onClick={handleExportDocument}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                {exportBusy ? '正在生成文件…' : `导出 ${docFormat.toUpperCase()}`}
              </button>
              <button
                type="button"
                onClick={handleCopyImage}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                复制图片
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
            <h2 className="text-sm font-semibold">打包可安装字体文件</h2>

            <div className="space-y-1.5">
              <label htmlFor="export-font-select" className="block text-xs font-medium">
                选择要导出的字体
              </label>
              <select
                id="export-font-select"
                value={selectedFont.id}
                onChange={(e) => handleSelectFont(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1E25] px-3 py-2 text-sm"
              >
                {store.fonts.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}（{f.isCustom ? `专属 · ${Object.keys(f.glyphs).length} 手绘字形` : '内置风格模板'}）
                  </option>
                ))}
              </select>
            </div>

            <div className="py-1 overflow-hidden">
              <FontSpecimenCanvas
                font={selectedFont}
                text="HandWrite 2026 一二三十人大"
                fontSize={28}
                width={500}
                height={62}
                isDark={isDark}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['ttf', 'TTF (TrueType)', 'Word、WPS、Windows / macOS 通用'],
                  ['otf', 'OTF (OpenType)', '跨平台排版与设计软件常用'],
                  ['woff', 'WOFF 网页字体', '标准 zlib 压缩网页字体文件'],
                  ['web-kit', 'WOFF2 兼容包', '下载 WOFF 字体与 @font-face CSS'],
                ] as const
              ).map(([id, label, desc]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFontFormat(id)}
                  className={`p-3 rounded-lg border text-left ${
                    fontFormat === id
                      ? 'border-[#0066CC] bg-[#0066CC]/[0.06] dark:border-[#3B93FF] dark:bg-[#3B93FF]/15'
                      : 'border-slate-200 dark:border-white/10'
                  }`}
                >
                  <div className="text-xs font-semibold">{label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{desc}</div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="export-family" className="block text-xs font-medium">
                  英文家族名
                </label>
                <input
                  id="export-family"
                  type="text"
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="export-designer" className="block text-xs font-medium">
                  作者署名
                </label>
                <input
                  id="export-designer"
                  type="text"
                  value={designer}
                  onChange={(e) => setDesigner(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="export-version" className="block text-xs font-medium">
                  版本号
                </label>
                <input
                  id="export-version"
                  type="text"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeStarterLatin}
                onChange={(e) => setIncludeStarterLatin(e.target.checked)}
              />
              自动补全基础英文字母（A–Z / a–z）、数字与常用标点矢量轮廓
            </label>

            <button
              type="button"
              disabled={exportBusy}
              onClick={handleExportFont}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              生成并下载字体文件
            </button>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
                  <FileCode2 className="w-4 h-4 text-slate-400" />
                  网页 CSS 引入配置
                </h2>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(cssSnippet);
                    if (ok) {
                      setCopiedCss(true);
                      store.notify('CSS 代码已复制', 'success');
                      window.setTimeout(() => setCopiedCss(false), 1800);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  {copiedCss ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCss ? '已复制' : '复制 CSS'}
                </button>
              </div>
              <pre className="p-3.5 rounded-lg bg-slate-900 text-slate-100 text-[12px] font-mono overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
                <code>{cssSnippet}</code>
              </pre>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-2.5">
              <h2 className="text-sm font-semibold">在 Word 与 WPS 中安装使用</h2>
              <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>下载导出的 TTF 或 OTF 字体文件到本地目录。</li>
                <li>Windows 系统右键文件选择「为所有用户安装」；macOS 双击后在字体册中点击「安装」。</li>
                <li>重新打开 Microsoft Word 或 WPS 文字，在字体下拉列表中选择设置的英文家族名即可输入。</li>
                <li>浏览器端直接生成标准 TTF / OTF / WOFF 二进制；如需原生 Brotli 压缩的 WOFF2，可使用桌面端打包或将 WOFF 与上方 CSS 一起部署。</li>
              </ol>
            </div>
          </div>
        </section>
      )}

      {/* Export History */}
      <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between">
          <h2 className="text-sm font-semibold">最近导出记录</h2>
          <span className="text-xs text-slate-400 tabular-nums">{store.exportRecords.length} 条</span>
        </div>
        {store.exportRecords.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-400">
            完成首次导出后，文件格式、规格与大小会记录在此处。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 border-b border-slate-200/70 dark:border-white/[0.06]">
                <tr>
                  <th className="px-5 py-2.5 font-medium">文件名</th>
                  <th className="px-4 py-2.5 font-medium">格式</th>
                  <th className="px-4 py-2.5 font-medium">规格说明</th>
                  <th className="px-4 py-2.5 font-medium text-right">体积</th>
                  <th className="px-5 py-2.5 font-medium text-right">时间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.05]">
                {store.exportRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {rec.fileName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">
                      {rec.format}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{rec.detail}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatBytes(rec.sizeBytes)}
                    </td>
                    <td className="px-5 py-2.5 text-right text-slate-400">
                      {formatRelativeTime(rec.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
