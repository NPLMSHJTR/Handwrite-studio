import { Download, PenTool, Plus } from 'lucide-react';
import { useStudioStore } from './store/useStudioStore';
import { AppShell } from './components/layout/AppShell';
import { HomeView } from './components/views/HomeView';
import { EditorView } from './components/views/EditorView';
import { TrainingView } from './components/views/TrainingView';
import { FontLibraryView } from './components/views/FontLibraryView';
import { TemplatesView } from './components/views/TemplatesView';
import { ExportView } from './components/views/ExportView';
import { CollabView } from './components/views/CollabView';
import { SettingsView } from './components/views/SettingsView';

const PAGE_TITLES = {
  home: '项目首页',
  editor: '手写编辑器',
  training: '字体训练中心',
  fonts: '字体资源库',
  templates: '纸张模板中心',
  export: '导出中心',
  collab: '协作空间',
  settings: '个人设置',
} as const;

export function App() {
  const store = useStudioStore();
  const page = store.activePage;

  const headerActions = (() => {
    if (page === 'editor') {
      return (
        <button
          type="button"
          onClick={() => store.setActivePage('export')}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          导出
        </button>
      );
    }
    if (page === 'home' || page === 'collab') {
      return (
        <button
          type="button"
          onClick={() => store.createProject()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          新建项目
        </button>
      );
    }
    if (page === 'export' || page === 'fonts' || page === 'templates') {
      return (
        <button
          type="button"
          onClick={() => store.setActivePage('editor')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
        >
          <PenTool className="w-3.5 h-3.5" />
          返回编辑器
        </button>
      );
    }
    return null;
  })();

  return (
    <AppShell
      store={store}
      headerTitle={PAGE_TITLES[page]}
      headerActions={headerActions}
      fullBleed={page === 'editor'}
    >
      {page === 'home' && <HomeView store={store} />}
      {page === 'editor' && <EditorView store={store} />}
      {page === 'training' && <TrainingView store={store} />}
      {page === 'fonts' && <FontLibraryView store={store} />}
      {page === 'templates' && <TemplatesView store={store} />}
      {page === 'export' && <ExportView store={store} />}
      {page === 'collab' && <CollabView store={store} />}
      {page === 'settings' && <SettingsView store={store} />}
    </AppShell>
  );
}

export default App;
