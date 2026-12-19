import type { Hint } from '@pt/contracts';

function label(value: string | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function candidateKey(hint: Hint): string {
  const target = label(hint.target);
  const endpoint = label(hint.endpoint ?? '');
  const weakness = label(hint.weakness_class?.trim() ? hint.weakness_class : hint.title);
  return `${target}|${endpoint}|${weakness}`;
}

export type MergeResult = { merged: Hint[]; capped: number };

export function mergeCandidates(hints: Hint[], cap = 0): MergeResult {
  const ordered = [...hints].sort((a, b) => {
    const rank = (hint: Hint): number => (hint.source_package === 'artex-scan' ? 0 : 1);
    return rank(a) - rank(b) || a.hint_id.localeCompare(b.hint_id);
  });
  const byKey = new Map<string, Hint>();
  for (const hint of ordered) {
    const key = candidateKey(hint);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...hint, sources: hint.sources ?? [hint.source_package] });
      continue;
    }
    const sources = new Set([...(existing.sources ?? []), ...(hint.sources ?? [hint.source_package])]);
    byKey.set(key, { ...existing, sources: [...sources].sort() });
  }
  const merged = [...byKey.values()];
  if (cap > 0 && merged.length > cap) {
    return { merged: merged.slice(0, cap), capped: merged.length - cap };
  }
  return { merged, capped: 0 };
}
