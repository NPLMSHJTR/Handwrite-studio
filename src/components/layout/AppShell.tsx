import { useState, type ReactNode } from 'react';
import {
  Download,
  FileSpreadsheet,
  Home,
  Menu,
  PenTool,
  Settings,
  Sparkles,
  Type,
  Users,
  X,
} from 'lucide-react';
import type { NavPage } from '../../types';
import type { StudioStore } from '../../store/useStudioStore';
import { BrandMark } from '../shared/BrandMark';
import { ASSET_AVATAR_USER } from '../../data/catalog';

interface NavItem {
  id: NavPage;
  label: string;
  shortLabel: string;
  icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: '项目首页', shortLabel: '首页', icon: Home },
  { id: 'editor', label: '手写编辑器', shortLabel: '编辑器', icon: PenTool },
  { id: 'training', label: '字体训练中心', shortLabel: '训练', icon: Sparkles },
  { id: 'fonts', label: '字体资源库', shortLabel: '字体库', icon: Type },
  { id: 'templates', label: '纸张模板中心', shortLabel: '模板', icon: FileSpreadsheet },
  { id: 'export', label: '导出中心', shortLabel: '导出', icon: Download },
  { id: 'collab', label: '协作空间', shortLabel: '协作', icon: Users },
  { id: 'settings', label: '个人设置', shortLabel: '设置', icon: Settings },
];

const MOBILE_TABS: NavPage[] = ['home', 'editor', 'training', 'fonts', 'export'];

interface AppShellProps {
  store: StudioStore;
  headerTitle: string;
  headerActions?: ReactNode;
  fullBleed?: boolean;
  children: ReactNode;
}

export function AppShell({
  store,
  headerTitle,
  headerActions,
  fullBleed = false,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNav = (page: NavPage) => {
    store.setActivePage(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F5F6F8] text-[#111418] dark:bg-[#0D0F12] dark:text-[#F1F3F5]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[228px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white/85 dark:bg-[#14171C]/90 backdrop-blur-md border-r border-slate-200/80 dark:border-white/[0.08]">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-slate-200/70 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 rounded-md"
          >
            <BrandMark className="w-6 h-6 shrink-0" />
            <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              HandWrite Studio
            </span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5" aria-label="主导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = store.activePage === item.id;
            const showTrainingPct =
              item.id === 'training' &&
              store.trainingTask &&
              store.trainingTask.status === 'running';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0066CC]/10 text-[#0058B3] dark:bg-[#3B93FF]/15 dark:text-[#6EB0FF]'
                    : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={active ? 2 : 1.75} />
                  <span className="truncate">{item.label}</span>
                </span>
                {showTrainingPct && store.trainingTask && (
                  <span className="font-mono text-[11px] tabular-nums text-[#0066CC] dark:text-[#6EB0FF]">
                    {store.trainingTask.progress}%
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200/70 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => handleNav('settings')}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors text-left"
          >
            <img
              src={ASSET_AVATAR_USER}
              alt={store.settings.displayName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate">
                {store.settings.displayName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {store.settings.offlineMode ? '离线模式' : '已同步本地空间'}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="关闭导航菜单"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/35 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-white dark:bg-[#14171C] border-r border-slate-200 dark:border-white/10 flex flex-col">
            <div className="h-12 px-4 flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.08]">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <BrandMark className="w-5 h-5" />
                HandWrite Studio
              </span>
              <button
                type="button"
                aria-label="关闭菜单"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto" aria-label="移动端完整导航">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = store.activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-[#0066CC]/10 text-[#0058B3] dark:bg-[#3B93FF]/15 dark:text-[#6EB0FF]'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div
        className={`flex-1 min-w-0 flex flex-col ${
          fullBleed ? 'min-h-screen lg:h-screen lg:overflow-hidden' : 'min-h-screen'
        }`}
      >
        {/* Contextual Top Bar (52px mobile, 56px desktop) */}
        <header className="sticky top-0 z-30 h-12 lg:h-14 px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-4 bg-white/85 dark:bg-[#14171C]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开导航菜单"
              className="lg:hidden p-1.5 -ml-1 rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-[14px] lg:text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">{headerActions}</div>
        </header>

        <main
          className={
            fullBleed
              ? 'flex-1 min-w-0 min-h-0 flex flex-col lg:overflow-hidden pb-14 lg:pb-0'
              : 'flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 lg:py-7 pb-20 lg:pb-10'
          }
        >
          {children}
        </main>
      </div>

      {/* Compact Mobile Bottom Tab Bar (52px -> total mobile sticky = 100px / 844px = 11.8% <= 15%) */}
      <nav
        aria-label="底部快捷导航"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-13 bg-white/95 dark:bg-[#14171C]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-white/[0.08] grid grid-cols-5"
      >
        {MOBILE_TABS.map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = item.icon;
          const active = store.activePage === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNav(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? 'text-[#0066CC] dark:text-[#6EB0FF]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={active ? 2.1 : 1.7} />
              <span className="whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Notifications */}
      {store.toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
        >
          {store.toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-[13px] font-medium shadow-lg border ${
                toast.tone === 'error'
                  ? 'bg-white dark:bg-[#1E1A1B] text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60'
                  : toast.tone === 'success'
                  ? 'bg-[#111418] dark:bg-[#F1F3F5] text-white dark:text-[#111418] border-transparent'
                  : 'bg-white dark:bg-[#1C2026] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-white/10'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                aria-label="关闭提示"
                onClick={() => store.dismissToast(toast.id)}
                className="opacity-70 hover:opacity-100 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
