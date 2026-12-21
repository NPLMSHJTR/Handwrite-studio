import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  GitMerge,
  History,
  Link2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { CollaboratorRole } from '../../types';
import type { StudioStore } from '../../store/useStudioStore';
import { countReadableStats } from '../../engine/layoutEngine';
import { copyTextToClipboard, formatRelativeTime } from '../../utils/fileHelpers';

const ROLE_LABELS: Record<CollaboratorRole, string> = {
  owner: '所有者',
  editor: '可编辑',
  commenter: '仅评论',
  viewer: '仅查看',
};

export function CollabView({ store }: { store: StudioStore }) {
  const { activeProject: project } = store;

  const [tab, setTab] = useState<'projects' | 'collab' | 'history'>('projects');
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<CollaboratorRole, 'owner'>>(
    store.settings.defaultShareRole
  );
  const [inviteError, setInviteError] = useState('');

  const [commentBody, setCommentBody] = useState('');
  const [commentAnchor, setCommentAnchor] = useState('');
  const [commentError, setCommentError] = useState('');
  const [commentFilter, setCommentFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const [snapshotNote, setSnapshotNote] = useState('');

  const visibleComments = useMemo(() => {
    return project.comments.filter((c) => {
      if (commentFilter === 'open') return !c.resolved;
      if (commentFilter === 'resolved') return c.resolved;
      return true;
    });
  }, [commentFilter, project.comments]);

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    const email = inviteEmail.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInviteError('请输入有效的电子邮箱地址');
      return;
    }
    if (project.collaborators.some((c) => c.email.toLowerCase() === email.toLowerCase())) {
      setInviteError('该成员已在当前项目中');
      return;
    }
    setInviteError('');
    store.inviteCollaborator(inviteName, email, inviteRole);
    setInviteName('');
    setInviteEmail('');
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) {
      setCommentError('请输入评论内容');
      return;
    }
    setCommentError('');
    store.addComment(commentBody, commentAnchor);
    setCommentBody('');
    setCommentAnchor('');
  };

  const handleCopyInviteLink = async () => {
    const shareUrl = `${window.location.origin}/?project=${encodeURIComponent(project.id)}`;
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) store.notify('已复制项目协作链接', 'success');
  };

  return (
    <div className="max-w-[1200px] mx-auto space-y-6">
      {/* Sync Status Strip */}
      <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
            {store.settings.offlineMode ? (
              <CloudOff className="w-5 h-5" />
            ) : (
              <Cloud className="w-5 h-5 text-[#0066CC] dark:text-[#6EB0FF]" />
            )}
          </div>
          <div>
            <h2 className="text-sm font-semibold">
              {store.settings.offlineMode ? '离线编辑模式（已暂停同步）' : '本地多端同步已开启'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              账号 {store.settings.displayName} · 上次同步 {formatRelativeTime(store.lastSyncedAt)} · 支持同浏览器多标签页实时联动
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={store.settings.offlineMode}
              onChange={(e) => store.updateSettings({ offlineMode: e.target.checked })}
            />
            离线模式
          </label>
          <button
            type="button"
            disabled={store.isSyncing}
            onClick={store.triggerSyncNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${store.isSyncing ? 'animate-spin' : ''}`} />
            {store.isSyncing ? '同步中…' : '立即同步'}
          </button>
        </div>
      </section>

      {/* Active Conflict Banner */}
      {store.conflict && (
        <section
          role="region"
          aria-label="版本冲突处理"
          className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/25 p-5 space-y-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                检测到与协作者「{store.conflict.collaboratorName}」的并发修改
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                为避免覆盖内容，请选择要保留的版本或自动合并两段修改。
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-white dark:bg-[#15181E] border border-slate-200 dark:border-white/10 space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-100">当前本地版本</div>
              <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap line-clamp-5">
                {store.conflict.localText}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-white dark:bg-[#15181E] border border-slate-200 dark:border-white/10 space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-100">
                {store.conflict.collaboratorName} 提交的版本
              </div>
              <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap line-clamp-5">
                {store.conflict.remoteText}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => store.resolveConflict('merge')}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white"
            >
              合并两段文本
            </button>
            <button
              type="button"
              onClick={() => store.resolveConflict('local')}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#1E232B] border border-slate-200 dark:border-white/10"
            >
              保留我的修改
            </button>
            <button
              type="button"
              onClick={() => store.resolveConflict('remote')}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#1E232B] border border-slate-200 dark:border-white/10"
            >
              采用协作者版本
            </button>
          </div>
        </section>
      )}

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.06] w-fit">
        {(
          [
            ['projects', '全部项目'],
            ['collab', '成员与评论'],
            ['history', '版本历史'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              tab === id
                ? 'bg-white dark:bg-[#222730] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'projects' && (
        <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 border-b border-slate-200/70 dark:border-white/[0.06]">
                <tr>
                  <th className="px-5 py-3 font-medium">项目名称</th>
                  <th className="px-4 py-3 font-medium">使用字体</th>
                  <th className="px-4 py-3 font-medium text-right">字数</th>
                  <th className="px-4 py-3 font-medium text-right">协作成员</th>
                  <th className="px-4 py-3 font-medium">同步状态</th>
                  <th className="px-4 py-3 font-medium">最近更新</th>
                  <th className="px-5 py-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.05]">
                {store.projects.map((p) => {
                  const font = store.fonts.find((f) => f.id === p.typography.fontId);
                  const stats = countReadableStats(p.text);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                        <button
                          type="button"
                          onClick={() => store.openProject(p.id)}
                          className="hover:text-[#0066CC] dark:hover:text-[#6EB0FF] text-left"
                        >
                          {p.title}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {font?.name ?? '默认字体'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {stats.nonSpace}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {p.collaborators.length} 人
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                          {p.syncStatus === 'synced' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              已同步
                            </>
                          ) : p.syncStatus === 'offline' ? (
                            <>
                              <CloudOff className="w-3.5 h-3.5 text-slate-400" />
                              离线待传
                            </>
                          ) : (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              待同步
                            </>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatRelativeTime(p.updatedAt)}</td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => store.openProject(p.id)}
                            className="px-2 py-1 rounded text-[#0066CC] dark:text-[#6EB0FF] hover:bg-[#0066CC]/10"
                          >
                            打开
                          </button>
                          <button
                            type="button"
                            aria-label={`复制 ${p.title}`}
                            onClick={() => store.duplicateProject(p.id)}
                            className="p-1.5 rounded text-slate-400 hover:text-slate-700"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`删除 ${p.title}`}
                            onClick={() => store.deleteProject(p.id)}
                            className="p-1.5 rounded text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'collab' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Collaborators */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold truncate">成员与权限 · {project.title}</h2>
              </div>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                复制链接
              </button>
            </div>

            <form onSubmit={handleInvite} className="space-y-2.5" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label htmlFor="invite-name" className="sr-only">
                    成员姓名
                  </label>
                  <input
                    id="invite-name"
                    type="text"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="姓名（选填）"
                    className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="invite-role" className="sr-only">
                    权限角色
                  </label>
                  <select
                    id="invite-role"
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as Exclude<CollaboratorRole, 'owner'>)
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1E25] px-2.5 py-2 text-xs"
                  >
                    <option value="editor">可编辑</option>
                    <option value="commenter">仅评论</option>
                    <option value="viewer">仅查看</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                <label htmlFor="invite-email" className="sr-only">
                  成员邮箱
                </label>
                <input
                  id="invite-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => {
                    setInviteEmail(e.target.value);
                    if (inviteError) setInviteError('');
                  }}
                  placeholder="输入协作者邮箱地址"
                  className="flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  邀请
                </button>
              </div>
              {inviteError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {inviteError}
                </p>
              )}
            </form>

            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
              {project.collaborators.map((c) => (
                <div key={c.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${c.accent}`}
                    >
                      {c.initials}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {c.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {c.email} · {c.lastActive}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {c.role === 'owner' ? (
                      <span className="text-xs text-slate-500">{ROLE_LABELS.owner}</span>
                    ) : (
                      <>
                        <select
                          aria-label={`修改 ${c.name} 的权限`}
                          value={c.role}
                          onChange={(e) =>
                            store.updateCollaboratorRole(
                              c.id,
                              e.target.value as Exclude<CollaboratorRole, 'owner'>
                            )
                          }
                          className="rounded border border-slate-200 dark:border-white/10 bg-transparent px-1.5 py-1 text-xs"
                        >
                          <option value="editor">可编辑</option>
                          <option value="commenter">仅评论</option>
                          <option value="viewer">仅查看</option>
                        </select>
                        <button
                          type="button"
                          aria-label={`移除成员 ${c.name}`}
                          onClick={() => store.removeCollaborator(c.id)}
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={store.simulateConflict}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <GitMerge className="w-3.5 h-3.5" />
                模拟并发修改冲突合并
              </button>
            </div>
          </div>

          {/* Comments */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-slate-400" />
                评审评论 ({project.comments.length})
              </h2>
              <div className="flex items-center gap-1">
                {(
                  [
                    ['all', '全部'],
                    ['open', '待处理'],
                    ['resolved', '已解决'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCommentFilter(id)}
                    className={`px-2.5 py-1 rounded text-xs font-medium ${
                      commentFilter === id
                        ? 'bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-white'
                        : 'text-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleAddComment} className="space-y-2" noValidate>
              <input
                type="text"
                aria-label="关联段落或位置"
                value={commentAnchor}
                onChange={(e) => setCommentAnchor(e.target.value)}
                placeholder="关联位置（选填，例如：第二段 / 落款）"
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-1.5 text-xs"
              />
              <textarea
                rows={2}
                aria-label="评论内容"
                value={commentBody}
                onChange={(e) => {
                  setCommentBody(e.target.value);
                  if (commentError) setCommentError('');
                }}
                placeholder="输入修改建议或批注意见…"
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-xs"
              />
              {commentError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {commentError}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white"
                >
                  发表评论
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
              {visibleComments.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">当前筛选下暂无评论。</p>
              ) : (
                visibleComments.map((cmt) => (
                  <article key={cmt.id} className="py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {cmt.author}
                        </span>
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-slate-500">{cmt.authorRole}</span>
                        {cmt.anchorText && (
                          <>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="text-slate-500">位置：{cmt.anchorText}</span>
                          </>
                        )}
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-slate-400">{formatRelativeTime(cmt.createdAt)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => store.toggleCommentResolved(cmt.id)}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {cmt.resolved ? '重新打开' : '标记已解决'}
                      </button>
                    </div>
                    <p
                      className={`text-xs leading-relaxed ${
                        cmt.resolved
                          ? 'text-slate-400 line-through'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {cmt.body}
                    </p>

                    {cmt.replies.length > 0 && (
                      <div className="pl-4 space-y-1.5">
                        {cmt.replies.map((rep) => (
                          <div key={rep.id} className="text-xs text-slate-600 dark:text-slate-300">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {rep.author}：
                            </span>
                            {rep.body}
                          </div>
                        ))}
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const val = replyDrafts[cmt.id]?.trim();
                        if (!val) return;
                        store.replyComment(cmt.id, val);
                        setReplyDrafts((prev) => ({ ...prev, [cmt.id]: '' }));
                      }}
                      className="flex gap-2 pt-1"
                    >
                      <input
                        type="text"
                        aria-label={`回复 ${cmt.author}`}
                        value={replyDrafts[cmt.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [cmt.id]: e.target.value }))
                        }
                        placeholder="写一条回复…"
                        className="flex-1 rounded-md border border-slate-200 dark:border-white/10 bg-transparent px-2.5 py-1 text-xs"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-md text-xs border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                      >
                        回复
                      </button>
                    </form>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {tab === 'history' && (
        <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
              <History className="w-4 h-4 text-slate-400" />
              版本历史 · {project.title}
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                store.saveSnapshot(snapshotNote);
                setSnapshotNote('');
              }}
              className="flex items-center gap-2"
            >
              <label htmlFor="history-snap-note" className="sr-only">
                新版本快照备注
              </label>
              <input
                id="history-snap-note"
                type="text"
                value={snapshotNote}
                onChange={(e) => setSnapshotNote(e.target.value)}
                placeholder="输入快照说明（选填）"
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0066CC] hover:bg-[#0052A3] text-white whitespace-nowrap"
              >
                保存当前版本
              </button>
            </form>
          </div>

          {project.snapshots.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              该项目尚无手动版本快照，点击上方「保存当前版本」即可留档。
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
              {project.snapshots.map((snap) => {
                const deltaText =
                  snap.charDelta > 0
                    ? `+${snap.charDelta} 字`
                    : snap.charDelta < 0
                    ? `${snap.charDelta} 字`
                    : '字数未变';
                return (
                  <div
                    key={snap.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {snap.label}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{snap.author}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono tabular-nums text-slate-500">{deltaText}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-400">{formatRelativeTime(snap.createdAt)}</span>
                      </div>
                      <p className="text-xs text-slate-500 truncate max-w-2xl">
                        {snap.text.replace(/\n+/g, ' ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => store.restoreSnapshot(snap.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      恢复此版本
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
