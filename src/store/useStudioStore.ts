import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CollaboratorRole,
  ConflictState,
  CustomPaperTemplate,
  ExportRecord,
  FontCategory,
  FontStyleParams,
  GlyphStroke,
  HandwritingFont,
  NavPage,
  PaperTemplateId,
  ProjectDocument,
  SampleAnalysisResult,
  TrainingTask,
  TypographyConfig,
  UserSettings,
} from '../types';
import { BUILTIN_FONTS, SEEDED_CUSTOM_FONTS } from '../data/catalog';
import { DEFAULT_USER_SETTINGS, SEED_PROJECTS } from '../data/seedProjects';
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from '../engine/history';
import { computeCharDelta, resolveConflictText } from '../engine/coverage';
import { makeId } from '../utils/fileHelpers';

const STORAGE_KEY = 'handwrite_studio_state_v1';
const CHANNEL_NAME = 'handwrite_studio_sync_v1';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface PersistedState {
  projects: ProjectDocument[];
  activeProjectId: string;
  fonts: HandwritingFont[];
  customTemplates: CustomPaperTemplate[];
  exportRecords: ExportRecord[];
  settings: UserSettings;
  lastSyncedAt: string;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        const mergedFonts = [
          ...BUILTIN_FONTS.map((bf) => {
            const saved = parsed.fonts?.find((f) => f.id === bf.id);
            return saved
              ? { ...bf, isFavorite: saved.isFavorite, defaultParams: saved.defaultParams ?? bf.defaultParams }
              : bf;
          }),
          ...(parsed.fonts?.filter((f) => f.isCustom) ?? SEEDED_CUSTOM_FONTS),
        ];
        const activeId = parsed.projects.some((p) => p.id === parsed.activeProjectId)
          ? (parsed.activeProjectId as string)
          : parsed.projects[0].id;
        return {
          projects: parsed.projects,
          activeProjectId: activeId,
          fonts: mergedFonts,
          customTemplates: Array.isArray(parsed.customTemplates) ? parsed.customTemplates : [],
          exportRecords: Array.isArray(parsed.exportRecords) ? parsed.exportRecords : [],
          settings: { ...DEFAULT_USER_SETTINGS, ...(parsed.settings ?? {}) },
          lastSyncedAt: parsed.lastSyncedAt ?? new Date().toISOString(),
        };
      }
    }
  } catch {
    // Corrupted or unavailable storage falls back cleanly to seed data
  }

  return {
    projects: SEED_PROJECTS,
    activeProjectId: SEED_PROJECTS[0].id,
    fonts: [...BUILTIN_FONTS, ...SEEDED_CUSTOM_FONTS],
    customTemplates: [],
    exportRecords: [],
    settings: DEFAULT_USER_SETTINGS,
    lastSyncedAt: new Date().toISOString(),
  };
}

export function useStudioStore() {
  const initial = useMemo(() => loadInitialState(), []);

  const [activePage, setActivePage] = useState<NavPage>('home');
  const [projects, setProjects] = useState<ProjectDocument[]>(initial.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(initial.activeProjectId);
  const [fonts, setFonts] = useState<HandwritingFont[]>(initial.fonts);
  const [selectedCustomFontId, setSelectedCustomFontId] = useState<string>(
    initial.fonts.find((f) => f.isCustom)?.id ?? ''
  );
  const [customTemplates, setCustomTemplates] = useState<CustomPaperTemplate[]>(initial.customTemplates);
  const [exportRecords, setExportRecords] = useState<ExportRecord[]>(initial.exportRecords);
  const [settings, setSettings] = useState<UserSettings>(initial.settings);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(initial.lastSyncedAt);
  const [isSyncing, setIsSyncing] = useState(false);
  const [trainingTask, setTrainingTask] = useState<TrainingTask | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Per-active-project undo/redo history
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );

  const [history, setHistory] = useState<HistoryState<ProjectDocument>>(() =>
    createHistory(activeProject, 40)
  );
  const lastHistoryProjectId = useRef<string>(activeProject.id);
  const trainingTimerRef = useRef<number | null>(null);
  const tabIdRef = useRef<string>(makeId('tab'));

  useEffect(() => {
    if (lastHistoryProjectId.current !== activeProject.id) {
      lastHistoryProjectId.current = activeProject.id;
      setHistory(createHistory(activeProject, 40));
    }
  }, [activeProject]);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Theme & reduced-motion binding on <html>
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldDark = settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
      root.classList.toggle('dark', shouldDark);
      root.classList.toggle('reduce-motion', settings.reduceMotion);
    };
    apply();
    if (settings.theme === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [settings.theme, settings.reduceMotion]);

  // Persist to localStorage (debounced slightly)
  const broadcastRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    broadcastRef.current = ch;
    ch.onmessage = (ev) => {
      const msg = ev.data as { sender?: string; projects?: ProjectDocument[]; syncedAt?: string };
      if (!msg || msg.sender === tabIdRef.current) return;
      if (Array.isArray(msg.projects) && msg.projects.length > 0 && !settings.offlineMode) {
        setProjects(msg.projects);
        if (msg.syncedAt) setLastSyncedAt(msg.syncedAt);
      }
    };
    return () => {
      ch.close();
      broadcastRef.current = null;
    };
  }, [settings.offlineMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const payload: PersistedState = {
          projects,
          activeProjectId,
          fonts,
          customTemplates,
          exportRecords: exportRecords.slice(0, 30),
          settings,
          lastSyncedAt,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Ignore quota exceeded silently; user can still export
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [projects, activeProjectId, fonts, customTemplates, exportRecords, settings, lastSyncedAt]);

  const updateProject = useCallback(
    (
      projectId: string,
      updater: (prev: ProjectDocument) => ProjectDocument,
      recordHistory = true
    ) => {
      setProjects((prevList) => {
        const idx = prevList.findIndex((p) => p.id === projectId);
        if (idx === -1) return prevList;
        const current = prevList[idx];
        const next: ProjectDocument = {
          ...updater(current),
          updatedAt: new Date().toISOString(),
          syncStatus: settings.offlineMode ? 'offline' : 'pending',
        };
        const copy = [...prevList];
        copy[idx] = next;

        if (recordHistory && projectId === lastHistoryProjectId.current) {
          setHistory((h) => pushHistory(h, next));
        }

        if (!settings.offlineMode && broadcastRef.current) {
          broadcastRef.current.postMessage({
            sender: tabIdRef.current,
            projects: copy,
            syncedAt: next.updatedAt,
          });
        }
        return copy;
      });
    },
    [settings.offlineMode]
  );

  const updateActiveProject = useCallback(
    (updater: (prev: ProjectDocument) => ProjectDocument, recordHistory = true) => {
      updateProject(activeProjectId, updater, recordHistory);
    },
    [activeProjectId, updateProject]
  );

  const updateActiveTypography = useCallback(
    (patch: Partial<TypographyConfig>, recordHistory = true) => {
      updateActiveProject(
        (p) => ({
          ...p,
          typography: { ...p.typography, ...patch },
        }),
        recordHistory
      );
    },
    [updateActiveProject]
  );

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const nextH = undoHistory(h);
      setProjects((list) =>
        list.map((p) => (p.id === nextH.present.id ? nextH.present : p))
      );
      return nextH;
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const nextH = redoHistory(h);
      setProjects((list) =>
        list.map((p) => (p.id === nextH.present.id ? nextH.present : p))
      );
      return nextH;
    });
  }, []);

  const createProject = useCallback(
    (opts?: {
      title?: string;
      templateId?: PaperTemplateId;
      fontId?: string;
      text?: string;
      openEditor?: boolean;
    }) => {
      const font = fonts.find((f) => f.id === opts?.fontId) ?? fonts[0];
      const now = new Date().toISOString();
      const newProj: ProjectDocument = {
        id: makeId('proj'),
        title: opts?.title?.trim() || `未命名手写稿 ${projects.length + 1}`,
        text: opts?.text ?? '在这里输入你想转换为手写字迹的内容。\n\n右侧面板可以随时调整字号、字间距、行距、倾斜度、墨水颜色与自然随机度。',
        seed: Math.floor(Math.random() * 900000) + 100000,
        typography: {
          fontId: font.id,
          fontSize: 28,
          letterSpacing: font.defaultParams.letterSpacing,
          lineHeight: font.defaultParams.lineHeight,
          slant: font.defaultParams.slant,
          strokeWeight: font.defaultParams.strokeWeight,
          inkColor: '#1B1F26',
          inkOpacity: 94,
          randomness: font.defaultParams.randomness,
          marginX: 68,
          marginY: 84,
          align: 'left',
        },
        templateId: opts?.templateId ?? 'lined',
        paperSize: settings.defaultPaperSize,
        orientation: 'portrait',
        paperTint: '#FFFFFF',
        extraBlocks: [],
        freehandStrokes: [],
        snapshots: [],
        collaborators: [
          {
            id: makeId('col'),
            name: settings.displayName,
            email: settings.email,
            role: 'owner',
            initials: settings.displayName.slice(0, 1) || '我',
            accent: 'bg-[#1D3557] text-white',
            lastActive: '当前在线',
            isOnline: true,
          },
        ],
        comments: [],
        syncStatus: settings.offlineMode ? 'offline' : 'synced',
        createdAt: now,
        updatedAt: now,
      };
      setProjects((prev) => [newProj, ...prev]);
      setActiveProjectId(newProj.id);
      if (opts?.openEditor !== false) setActivePage('editor');
      notify(`已创建项目「${newProj.title}」`, 'success');
      return newProj;
    },
    [fonts, notify, projects.length, settings]
  );

  const duplicateProject = useCallback(
    (projectId: string) => {
      const source = projects.find((p) => p.id === projectId);
      if (!source) return;
      const now = new Date().toISOString();
      const copy: ProjectDocument = {
        ...JSON.parse(JSON.stringify(source)),
        id: makeId('proj'),
        title: `${source.title}（副本）`,
        createdAt: now,
        updatedAt: now,
      };
      setProjects((prev) => [copy, ...prev]);
      notify(`已复制项目「${copy.title}」`, 'success');
    },
    [notify, projects]
  );

  const deleteProject = useCallback(
    (projectId: string) => {
      if (projects.length <= 1) {
        notify('至少需要保留一个项目', 'error');
        return;
      }
      const target = projects.find((p) => p.id === projectId);
      const remaining = projects.filter((p) => p.id !== projectId);
      setProjects(remaining);
      if (activeProjectId === projectId) {
        setActiveProjectId(remaining[0].id);
      }
      if (target) notify(`已删除项目「${target.title}」`, 'info');
    },
    [activeProjectId, notify, projects]
  );

  const openProject = useCallback((projectId: string) => {
    setActiveProjectId(projectId);
    setActivePage('editor');
  }, []);

  // Font management & training
  const toggleFavoriteFont = useCallback((fontId: string) => {
    setFonts((prev) =>
      prev.map((f) => (f.id === fontId ? { ...f, isFavorite: !f.isFavorite } : f))
    );
  }, []);

  const updateFontParams = useCallback((fontId: string, patch: Partial<FontStyleParams>) => {
    setFonts((prev) =>
      prev.map((f) =>
        f.id === fontId
          ? {
              ...f,
              defaultParams: { ...f.defaultParams, ...patch },
              updatedAt: new Date().toISOString(),
            }
          : f
      )
    );
  }, []);

  const createCustomFont = useCallback(
    (name: string, englishName: string, category: FontCategory, baseFontId: string) => {
      const base = fonts.find((f) => f.id === baseFontId) ?? fonts[0];
      const now = new Date().toISOString();
      const created: HandwritingFont = {
        id: makeId('custom'),
        name: name.trim(),
        englishName: englishName.trim() || 'MyHandWrite',
        category,
        description: `基于「${base.name}」创建的个人手写字体模型。`,
        cssFamily: base.cssFamily,
        isCustom: true,
        isFavorite: false,
        baseWeight: base.baseWeight,
        defaultParams: { ...base.defaultParams },
        sampleLine: `${name.trim()} · 见字如晤 2026`,
        glyphs: {},
        createdAt: now,
        updatedAt: now,
        trainingStatus: 'draft',
        trainingProgress: 0,
        designer: settings.displayName,
        version: '0.1',
      };
      setFonts((prev) => [...prev, created]);
      setSelectedCustomFontId(created.id);
      notify(`已创建专属字体「${created.name}」`, 'success');
      return created;
    },
    [fonts, notify, settings.displayName]
  );

  const deleteCustomFont = useCallback(
    (fontId: string) => {
      const target = fonts.find((f) => f.id === fontId && f.isCustom);
      if (!target) return;
      const nextFonts = fonts.filter((f) => f.id !== fontId);
      setFonts(nextFonts);
      if (selectedCustomFontId === fontId) {
        setSelectedCustomFontId(nextFonts.find((f) => f.isCustom)?.id ?? '');
      }
      // Fallback any project referencing deleted font
      setProjects((prev) =>
        prev.map((p) =>
          p.typography.fontId === fontId
            ? { ...p, typography: { ...p.typography, fontId: BUILTIN_FONTS[0].id } }
            : p
        )
      );
      notify(`已删除字体「${target.name}」`, 'info');
    },
    [fonts, notify, selectedCustomFontId]
  );

  const saveCustomGlyph = useCallback((fontId: string, char: string, strokes: GlyphStroke[]) => {
    setFonts((prev) =>
      prev.map((f) => {
        if (f.id !== fontId) return f;
        const nextGlyphs = { ...f.glyphs };
        if (strokes.length === 0) delete nextGlyphs[char];
        else nextGlyphs[char] = strokes;
        return {
          ...f,
          glyphs: nextGlyphs,
          updatedAt: new Date().toISOString(),
        };
      })
    );
  }, []);

  const saveSampleAnalysis = useCallback(
    (fontId: string, result: SampleAnalysisResult, applyParams: boolean) => {
      setFonts((prev) =>
        prev.map((f) => {
          if (f.id !== fontId) return f;
          return {
            ...f,
            sampleAnalysis: result,
            defaultParams: applyParams
              ? {
                  ...f.defaultParams,
                  slant: result.estimatedSlant,
                  strokeWeight: result.estimatedWeight,
                  randomness: result.estimatedRandomness,
                }
              : f.defaultParams,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      if (applyParams) notify('已将识别的笔迹特征写入当前字体参数', 'success');
    },
    [notify]
  );

  const startFontTraining = useCallback(
    (fontId: string) => {
      const target = fonts.find((f) => f.id === fontId && f.isCustom);
      if (!target) return;
      if (trainingTimerRef.current !== null) {
        window.clearInterval(trainingTimerRef.current);
      }

      const stages = [
        { at: 10, label: '正在标准化字形坐标与笔压曲线…' },
        { at: 32, label: '正在提取主倾斜角与连笔转折特征…' },
        { at: 58, label: '正在拟合中英文基线与字宽分布…' },
        { at: 82, label: '正在合成矢量字形轮廓与风格补偿…' },
        { at: 100, label: '训练完成，可用于排版与导出' },
      ];

      setTrainingTask({
        fontId,
        fontName: target.name,
        progress: 6,
        stage: stages[0].label,
        status: 'running',
        startedAt: new Date().toISOString(),
      });

      setFonts((prev) =>
        prev.map((f) =>
          f.id === fontId ? { ...f, trainingStatus: 'training', trainingProgress: 6 } : f
        )
      );

      let progress = 6;
      trainingTimerRef.current = window.setInterval(() => {
        progress = Math.min(100, progress + 12);
        const currentStage =
          stages.find((s) => progress <= s.at)?.label ?? stages[stages.length - 1].label;

        if (progress >= 100) {
          if (trainingTimerRef.current !== null) {
            window.clearInterval(trainingTimerRef.current);
            trainingTimerRef.current = null;
          }
          setTrainingTask({
            fontId,
            fontName: target.name,
            progress: 100,
            stage: currentStage,
            status: 'completed',
            startedAt: new Date().toISOString(),
          });
          setFonts((prev) =>
            prev.map((f) =>
              f.id === fontId
                ? {
                    ...f,
                    trainingStatus: 'ready',
                    trainingProgress: 100,
                    version: f.version === '0.1' ? '1.0' : f.version,
                    updatedAt: new Date().toISOString(),
                  }
                : f
            )
          );
          notify(`字体「${target.name}」训练完成`, 'success');
        } else {
          setTrainingTask((prev) =>
            prev ? { ...prev, progress, stage: currentStage } : null
          );
          setFonts((prev) =>
            prev.map((f) => (f.id === fontId ? { ...f, trainingProgress: progress } : f))
          );
        }
      }, 260);
    },
    [fonts, notify]
  );

  const cancelFontTraining = useCallback(() => {
    if (trainingTimerRef.current !== null) {
      window.clearInterval(trainingTimerRef.current);
      trainingTimerRef.current = null;
    }
    setTrainingTask((prev) => {
      if (!prev) return null;
      setFonts((list) =>
        list.map((f) =>
          f.id === prev.fontId ? { ...f, trainingStatus: 'draft', trainingProgress: 0 } : f
        )
      );
      return null;
    });
    notify('已取消字体训练任务', 'info');
  }, [notify]);

  useEffect(() => {
    return () => {
      if (trainingTimerRef.current !== null) window.clearInterval(trainingTimerRef.current);
    };
  }, []);

  // Custom templates
  const addCustomTemplate = useCallback(
    (tpl: Omit<CustomPaperTemplate, 'id' | 'createdAt' | 'category'>) => {
      const created: CustomPaperTemplate = {
        ...tpl,
        id: makeId('tpl'),
        category: '自定义',
        createdAt: new Date().toISOString(),
      };
      setCustomTemplates((prev) => [created, ...prev]);
      notify(`已保存自定义纸张模板「${created.name}」`, 'success');
      return created;
    },
    [notify]
  );

  const deleteCustomTemplate = useCallback(
    (tplId: string) => {
      setCustomTemplates((prev) => prev.filter((t) => t.id !== tplId));
      notify('已移除自定义模板', 'info');
    },
    [notify]
  );

  // Snapshots & collaboration
  const saveSnapshot = useCallback(
    (label: string) => {
      const trimmed = label.trim() || `自动快照 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
      updateActiveProject((p) => {
        const lastText = p.snapshots[0]?.text ?? '';
        const snap = {
          id: makeId('snap'),
          label: trimmed,
          author: settings.displayName,
          createdAt: new Date().toISOString(),
          text: p.text,
          fontId: p.typography.fontId,
          templateId: p.templateId,
          charDelta: computeCharDelta(lastText, p.text),
          typography: { ...p.typography },
        };
        return { ...p, snapshots: [snap, ...p.snapshots].slice(0, 30) };
      }, false);
      notify(`已保存版本快照「${trimmed}」`, 'success');
    },
    [notify, settings.displayName, updateActiveProject]
  );

  const restoreSnapshot = useCallback(
    (snapshotId: string) => {
      const snap = activeProject.snapshots.find((s) => s.id === snapshotId);
      if (!snap) return;
      updateActiveProject((p) => ({
        ...p,
        text: snap.text,
        templateId: snap.templateId,
        typography: { ...snap.typography },
      }));
      notify(`已恢复至版本「${snap.label}」`, 'success');
    },
    [activeProject.snapshots, notify, updateActiveProject]
  );

  const inviteCollaborator = useCallback(
    (name: string, email: string, role: Exclude<CollaboratorRole, 'owner'>) => {
      const accents = [
        'bg-[#1D3557] text-white',
        'bg-[#234E44] text-white',
        'bg-[#475569] text-white',
        'bg-[#7A2730] text-white',
      ];
      updateActiveProject((p) => {
        if (p.collaborators.some((c) => c.email.toLowerCase() === email.toLowerCase())) {
          return p;
        }
        return {
          ...p,
          collaborators: [
            ...p.collaborators,
            {
              id: makeId('col'),
              name: name.trim() || email.split('@')[0],
              email: email.trim(),
              role,
              initials: (name.trim() || email).slice(0, 1).toUpperCase(),
              accent: accents[p.collaborators.length % accents.length],
              lastActive: '刚刚受邀',
              isOnline: false,
            },
          ],
        };
      }, false);
      notify(`已向 ${email.trim()} 发送协作邀请`, 'success');
    },
    [notify, updateActiveProject]
  );

  const updateCollaboratorRole = useCallback(
    (collaboratorId: string, role: Exclude<CollaboratorRole, 'owner'>) => {
      updateActiveProject(
        (p) => ({
          ...p,
          collaborators: p.collaborators.map((c) =>
            c.id === collaboratorId && c.role !== 'owner' ? { ...c, role } : c
          ),
        }),
        false
      );
      notify('已更新成员权限', 'info');
    },
    [notify, updateActiveProject]
  );

  const removeCollaborator = useCallback(
    (collaboratorId: string) => {
      updateActiveProject(
        (p) => ({
          ...p,
          collaborators: p.collaborators.filter(
            (c) => !(c.id === collaboratorId && c.role !== 'owner')
          ),
        }),
        false
      );
      notify('已移除协作成员', 'info');
    },
    [notify, updateActiveProject]
  );

  const addComment = useCallback(
    (body: string, anchorText?: string) => {
      const trimmed = body.trim();
      if (!trimmed) return;
      updateActiveProject(
        (p) => ({
          ...p,
          comments: [
            {
              id: makeId('cmt'),
              author: settings.displayName,
              authorRole: '所有者',
              body: trimmed,
              createdAt: new Date().toISOString(),
              resolved: false,
              anchorText: anchorText?.trim() || undefined,
              replies: [],
            },
            ...p.comments,
          ],
        }),
        false
      );
      notify('评论已发表', 'success');
    },
    [notify, settings.displayName, updateActiveProject]
  );

  const replyComment = useCallback(
    (commentId: string, body: string) => {
      const trimmed = body.trim();
      if (!trimmed) return;
      updateActiveProject(
        (p) => ({
          ...p,
          comments: p.comments.map((c) =>
            c.id === commentId
              ? {
                  ...c,
                  replies: [
                    ...c.replies,
                    {
                      id: makeId('rep'),
                      author: settings.displayName,
                      body: trimmed,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }
              : c
          ),
        }),
        false
      );
    },
    [settings.displayName, updateActiveProject]
  );

  const toggleCommentResolved = useCallback(
    (commentId: string) => {
      updateActiveProject(
        (p) => ({
          ...p,
          comments: p.comments.map((c) =>
            c.id === commentId ? { ...c, resolved: !c.resolved } : c
          ),
        }),
        false
      );
    },
    [updateActiveProject]
  );

  const triggerSyncNow = useCallback(() => {
    if (settings.offlineMode) {
      notify('当前处于离线编辑模式，关闭离线模式后将自动同步', 'info');
      return;
    }
    setIsSyncing(true);
    window.setTimeout(() => {
      const now = new Date().toISOString();
      setProjects((prev) => {
        const synced = prev.map((p) => ({ ...p, syncStatus: 'synced' as const }));
        if (broadcastRef.current) {
          broadcastRef.current.postMessage({
            sender: tabIdRef.current,
            projects: synced,
            syncedAt: now,
          });
        }
        return synced;
      });
      setLastSyncedAt(now);
      setIsSyncing(false);
      notify('所有项目已同步至本地多端缓存', 'success');
    }, 350);
  }, [notify, settings.offlineMode]);

  const simulateConflict = useCallback(() => {
    const baseText = activeProject.snapshots[0]?.text ?? activeProject.text;
    const remoteText = `${activeProject.text.trim()}\n\n（周明建议补充：附寄一张春季拍摄的明信片，盼复。）`;
    setConflict({
      projectId: activeProject.id,
      collaboratorName: '周明',
      baseText,
      localText: activeProject.text,
      remoteText,
      detectedAt: new Date().toISOString(),
    });
  }, [activeProject]);

  const resolveConflict = useCallback(
    (strategy: 'local' | 'remote' | 'merge') => {
      if (!conflict) return;
      const merged = resolveConflictText(conflict.localText, conflict.remoteText, strategy);
      updateProject(conflict.projectId, (p) => ({ ...p, text: merged, syncStatus: 'synced' }));
      setConflict(null);
      notify(
        strategy === 'merge'
          ? '已合并双方修改内容'
          : strategy === 'remote'
          ? '已采用协作者版本'
          : '已保留当前本地版本',
        'success'
      );
    },
    [conflict, notify, updateProject]
  );

  const addExportRecord = useCallback((rec: Omit<ExportRecord, 'id' | 'createdAt'>) => {
    setExportRecords((prev) => [
      { ...rec, id: makeId('exp'), createdAt: new Date().toISOString() },
      ...prev.slice(0, 29),
    ]);
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (prev.offlineMode && !next.offlineMode) {
          // Reconnected from offline: mark synced
          setProjects((list) => list.map((p) => ({ ...p, syncStatus: 'synced' })));
          setLastSyncedAt(new Date().toISOString());
        }
        return next;
      });
    },
    []
  );

  const resetDemoWorkspace = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setProjects(SEED_PROJECTS);
    setActiveProjectId(SEED_PROJECTS[0].id);
    setFonts([...BUILTIN_FONTS, ...SEEDED_CUSTOM_FONTS]);
    setSelectedCustomFontId(SEEDED_CUSTOM_FONTS[0].id);
    setCustomTemplates([]);
    setExportRecords([]);
    setSettings(DEFAULT_USER_SETTINGS);
    setConflict(null);
    notify('已恢复默认示例工作区', 'info');
  }, [notify]);

  const activeFont = useMemo(
    () => fonts.find((f) => f.id === activeProject.typography.fontId) ?? fonts[0],
    [fonts, activeProject.typography.fontId]
  );

  return {
    activePage,
    setActivePage,
    projects,
    activeProject,
    activeFont,
    fonts,
    selectedCustomFontId,
    setSelectedCustomFontId,
    customTemplates,
    exportRecords,
    settings,
    lastSyncedAt,
    isSyncing,
    trainingTask,
    conflict,
    toasts,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    notify,
    dismissToast,
    updateActiveProject,
    updateActiveTypography,
    undo,
    redo,
    createProject,
    duplicateProject,
    deleteProject,
    openProject,
    toggleFavoriteFont,
    updateFontParams,
    createCustomFont,
    deleteCustomFont,
    saveCustomGlyph,
    saveSampleAnalysis,
    startFontTraining,
    cancelFontTraining,
    addCustomTemplate,
    deleteCustomTemplate,
    saveSnapshot,
    restoreSnapshot,
    inviteCollaborator,
    updateCollaboratorRole,
    removeCollaborator,
    addComment,
    replyComment,
    toggleCommentResolved,
    triggerSyncNow,
    simulateConflict,
    resolveConflict,
    dismissConflict: () => setConflict(null),
    addExportRecord,
    updateSettings,
    resetDemoWorkspace,
  };
}

export type StudioStore = ReturnType<typeof useStudioStore>;
