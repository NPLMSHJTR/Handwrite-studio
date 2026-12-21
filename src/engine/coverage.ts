import type { CustomGlyphMap } from '../types';

export type CharsetGroupId = 'upper' | 'lower' | 'digits' | 'symbols' | 'cjk';

export interface CharsetGroup {
  id: CharsetGroupId;
  label: string;
  chars: string[];
  recommendedMin: number;
}

export const CHARSET_GROUPS: CharsetGroup[] = [
  {
    id: 'cjk',
    label: '核心汉字',
    chars: Array.from(
      '一二三十人大中日山上下个木手文心的是不了我在有他这为来以们到说和也子时出要就得可你'
    ),
    recommendedMin: 12,
  },
  {
    id: 'upper',
    label: '大写英文',
    chars: Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ'),
    recommendedMin: 10,
  },
  {
    id: 'lower',
    label: '小写英文',
    chars: Array.from('abcdefghijklmnopqrstuvwxyz'),
    recommendedMin: 10,
  },
  {
    id: 'digits',
    label: '数字',
    chars: Array.from('0123456789'),
    recommendedMin: 10,
  },
  {
    id: 'symbols',
    label: '常用符号',
    chars: Array.from('，。！？、；：（）·,.!?:;-+/@'),
    recommendedMin: 6,
  },
];

export interface GroupCoverage {
  id: CharsetGroupId;
  label: string;
  total: number;
  completed: number;
  percent: number;
  missingSample: string[];
  meetsRecommended: boolean;
}

export interface FontCoverageReport {
  totalTracked: number;
  totalCompleted: number;
  extraDrawn: number;
  overallPercent: number;
  groups: GroupCoverage[];
  warnings: string[];
  readinessLabel: '待采集样本' | '基础可用' | '推荐导出' | '高完整度';
}

export function analyzeFontCoverage(glyphs: CustomGlyphMap): FontCoverageReport {
  const drawnSet = new Set(
    Object.entries(glyphs)
      .filter(([, strokes]) => Array.isArray(strokes) && strokes.length > 0)
      .map(([ch]) => ch)
  );

  const trackedSet = new Set<string>();
  const groups: GroupCoverage[] = [];
  const warnings: string[] = [];

  for (const group of CHARSET_GROUPS) {
    let completed = 0;
    const missing: string[] = [];
    for (const ch of group.chars) {
      trackedSet.add(ch);
      if (drawnSet.has(ch)) {
        completed++;
      } else if (missing.length < 8) {
        missing.push(ch);
      }
    }
    const percent = group.chars.length === 0 ? 0 : Math.round((completed / group.chars.length) * 100);
    const meetsRecommended = completed >= group.recommendedMin;
    groups.push({
      id: group.id,
      label: group.label,
      total: group.chars.length,
      completed,
      percent,
      missingSample: missing,
      meetsRecommended,
    });

    if (completed === 0) {
      warnings.push(`「${group.label}」尚未录入字形，导出与排版将使用风格模型补全。`);
    } else if (!meetsRecommended) {
      warnings.push(
        `「${group.label}」已录入 ${completed}/${group.chars.length} 字，建议至少完成 ${group.recommendedMin} 字以提升笔迹还原度。`
      );
    }
  }

  let extraDrawn = 0;
  for (const ch of drawnSet) {
    if (!trackedSet.has(ch)) extraDrawn++;
  }

  const totalTracked = trackedSet.size;
  const totalCompleted = groups.reduce((sum, g) => sum + g.completed, 0);
  const overallPercent = totalTracked === 0 ? 0 : Math.round((totalCompleted / totalTracked) * 100);

  let readinessLabel: FontCoverageReport['readinessLabel'] = '待采集样本';
  if (overallPercent >= 70) readinessLabel = '高完整度';
  else if (overallPercent >= 30 || totalCompleted >= 24) readinessLabel = '推荐导出';
  else if (totalCompleted >= 1) readinessLabel = '基础可用';

  return {
    totalTracked,
    totalCompleted,
    extraDrawn,
    overallPercent,
    groups,
    warnings,
    readinessLabel,
  };
}

export function detectTextConflict(
  baseText: string,
  localText: string,
  remoteText: string
): boolean {
  return localText !== baseText && remoteText !== baseText && localText !== remoteText;
}

export function resolveConflictText(
  localText: string,
  remoteText: string,
  strategy: 'local' | 'remote' | 'merge'
): string {
  if (strategy === 'local') return localText;
  if (strategy === 'remote') return remoteText;
  const trimmedLocal = localText.trimEnd();
  const trimmedRemote = remoteText.trimStart();
  if (!trimmedLocal) return remoteText;
  if (!trimmedRemote) return localText;
  return `${trimmedLocal}\n\n${trimmedRemote}`;
}

export function computeCharDelta(previousText: string, nextText: string): number {
  return Array.from(nextText).length - Array.from(previousText).length;
}
