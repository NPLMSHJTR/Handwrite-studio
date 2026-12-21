import { useMemo, useState } from 'react';
import { Download, RotateCcw, ShieldCheck } from 'lucide-react';
import type { CollaboratorRole, PaperSizeId, ThemeMode } from '../../types';
import type { StudioStore } from '../../store/useStudioStore';
import { ASSET_AVATAR_USER } from '../../data/catalog';
import { PAPER_DIMENSIONS } from '../../engine/layoutEngine';
import { formatBytes } from '../../engine/fontExporter';
import { downloadBlob, estimateLocalStorageBytes } from '../../utils/fileHelpers';

export function SettingsView({ store }: { store: StudioStore }) {
  const { settings } = store;
  const [name, setName] = useState(settings.displayName);
  const [email, setEmail] = useState(settings.email);
  const [signature, setSignature] = useState(settings.signature);
  const [profileError, setProfileError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const storageBytes = useMemo(
    () => estimateLocalStorageBytes(),
    [store.projects, store.fonts, store.customTemplates, store.exportRecords]
  );

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setProfileError('显示名称不能为空');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setProfileError('请输入有效的电子邮箱');
      return;
    }
    setProfileError('');
    store.updateSettings({
      displayName: name.trim(),
      email: email.trim(),
      signature: signature.trim(),
    });
    store.notify('个人资料已保存', 'success');
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      projects: store.projects,
      customFonts: store.fonts.filter((f) => f.isCustom),
      settings: store.settings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    downloadBlob(blob, `handwrite-studio-backup-${new Date().toISOString().slice(0, 10)}.json`);
    store.notify('工作区备份文件已下载', 'success');
  };

  return (
    <div className="max-w-[860px] mx-auto space-y-6">
      {/* Profile */}
      <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-4">
          <img
            src={ASSET_AVATAR_USER}
            alt={settings.displayName}
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-full object-cover bg-slate-200 dark:bg-slate-800 shrink-0"
          />
          <div>
            <h2 className="text-sm font-semibold">个人资料与创作者署名</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              署名信息会用于协作评论、版本快照及导出字体的作者元数据。
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label htmlFor="set-name" className="block text-xs font-medium">
                显示名称
              </label>
              <input
                id="set-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="set-email" className="block text-xs font-medium">
                联系邮箱
              </label>
              <input
                id="set-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="set-sign" className="block text-xs font-medium">
                默认落款签名
              </label>
              <input
                id="set-sign"
                type="text"
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-sm"
              />
            </div>
          </div>
          {profileError && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {profileError}
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white"
            >
              保存资料
            </button>
          </div>
        </form>
      </section>

      {/* Appearance & Defaults */}
      <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] divide-y divide-slate-200/70 dark:divide-white/[0.06]">
        <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold">界面外观</h2>
            <p className="text-xs text-slate-500 mt-0.5">切换浅色、深色或自动跟随系统主题。</p>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
            {(
              [
                ['light', '浅色'],
                ['dark', '深色'],
                ['system', '跟随系统'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={settings.theme === mode}
                onClick={() => store.updateSettings({ theme: mode as ThemeMode })}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  settings.theme === mode
                    ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <label htmlFor="set-default-paper" className="text-sm font-medium block">
              新建项目默认纸张
            </label>
            <p className="text-xs text-slate-500 mt-0.5">创建空白手写稿时默认使用的画布规格。</p>
          </div>
          <select
            id="set-default-paper"
            value={settings.defaultPaperSize}
            onChange={(e) =>
              store.updateSettings({ defaultPaperSize: e.target.value as PaperSizeId })
            }
            className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1E25] px-3 py-2 text-xs"
          >
            {Object.values(PAPER_DIMENSIONS).map((d) => (
              <option key={d.id} value={d.id}>
                {d.label} ({d.detail})
              </option>
            ))}
          </select>
        </div>

        <div className="p-5 sm:p-6 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium">减少界面过渡动效</div>
            <p className="text-xs text-slate-500 mt-0.5">降低按钮与面板的动态过渡，提升低功耗设备流畅度。</p>
          </div>
          <input
            type="checkbox"
            aria-label="减少界面过渡动效"
            checked={settings.reduceMotion}
            onChange={(e) => store.updateSettings({ reduceMotion: e.target.checked })}
            className="w-4 h-4"
          />
        </div>
      </section>

      {/* Privacy & Storage */}
      <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] divide-y divide-slate-200/70 dark:divide-white/[0.06]">
        <div className="p-5 sm:p-6 flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#0066CC] dark:text-[#6EB0FF] shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-medium">笔迹样本仅本地处理</div>
              <p className="text-xs text-slate-500 mt-0.5">
                手写扫描件分析、字形绘制与字体打包均在设备本地运行，不向第三方上传个人笔迹原图。
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            aria-label="启用本地字体隐私保护"
            checked={settings.encryptLocalFonts}
            onChange={(e) => store.updateSettings({ encryptLocalFonts: e.target.checked })}
            className="w-4 h-4 shrink-0"
          />
        </div>

        <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <label htmlFor="set-share-role" className="text-sm font-medium block">
              协作邀请默认权限
            </label>
            <p className="text-xs text-slate-500 mt-0.5">邀请新成员加入项目时的默认角色。</p>
          </div>
          <select
            id="set-share-role"
            value={settings.defaultShareRole}
            onChange={(e) =>
              store.updateSettings({
                defaultShareRole: e.target.value as Exclude<CollaboratorRole, 'owner'>,
              })
            }
            className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1E25] px-3 py-2 text-xs"
          >
            <option value="editor">可编辑</option>
            <option value="commenter">仅评论</option>
            <option value="viewer">仅查看</option>
          </select>
        </div>

        <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium">本地缓存与工作区备份</div>
            <p className="text-xs text-slate-500 mt-0.5">
              当前已占用浏览器存储约 <span className="font-mono tabular-nums">{formatBytes(storageBytes)}</span>（含项目、自定义字形与设置）。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <Download className="w-3.5 h-3.5" />
              导出 JSON 备份
            </button>
            {confirmReset ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    store.resetDemoWorkspace();
                    setConfirmReset(false);
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-medium bg-red-600 text-white"
                >
                  确认重置
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-2 rounded-lg text-xs border border-slate-200 dark:border-white/10"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                恢复默认示例
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Multi-Platform Note */}
      <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 sm:p-6 space-y-2">
        <h2 className="text-sm font-semibold">跨端使用说明</h2>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          当前 Web 创作端已完整适配 macOS / Windows 桌面宽屏快捷键操作，以及 iOS / Android 手机与平板触控临摹书写。使用系统浏览器的「添加到主屏幕」或「安装应用」即可获得近原生独立窗口体验；导出的 TTF / OTF 字体文件可直接安装至桌面端 Word 与 WPS。
        </p>
      </section>
    </div>
  );
}
