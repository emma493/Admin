import { memo, useEffect, useMemo, useState } from 'react';
import { Clapperboard, Eye, Heart, Loader2, Search, Trash2, Tags } from 'lucide-react';
import {
  subscribeToVideos,
  deleteVideoDoc,
  deleteVideoDocs,
  toggleVideoStatus,
  updateVideoCategory,
} from '../lib/firebase';
import { subscribeToCreators } from '../lib/creators';
import type { CreatorDocument, VideoCategory, VideoDocument } from '../types';
import Dropdown from '../components/Dropdown';

const surface = { background: '#1E1F27', border: '1px solid rgba(255,255,255,0.08)' };

function creatorName(id: string | undefined, creators: CreatorDocument[]): string {
  if (!id) return 'Unlinked';
  return creators.find((c) => c.id === id)?.username ?? 'Unknown';
}

function hlsLabel(v: VideoDocument): { text: string; color: string } {
  if (v.status === 'ready' && v.hls_url) return { text: 'HLS ready', color: '#34d399' };
  if (v.status === 'failed') return { text: 'Failed', color: '#FF2B55' };
  return { text: 'Processing', color: '#fbbf24' };
}

const VideoRow = memo(function VideoRow({
  v,
  creatorLabel,
  onToggle,
  onDelete,
  onAssign,
  onSelect,
  selected,
  busy,
  assignBusy,
}: {
  v: VideoDocument;
  creatorLabel: string;
  onToggle: (id: string, current: boolean) => void;
  onDelete: (id: string) => void;
  onAssign: (id: string, category: VideoCategory) => void;
  onSelect?: (id: string, checked: boolean) => void;
  selected?: boolean;
  busy: boolean;
  assignBusy: boolean;
}) {
  const hls = hlsLabel(v);
  return (
    <div className="rounded-[14px] p-4 grid gap-2.5" style={surface}>
      <div className="flex items-center gap-2 flex-wrap">
        {onSelect && (
          <label className="flex items-center gap-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={!!selected}
              onChange={(e) => onSelect(v.id, e.target.checked)}
              className="w-4 h-4 rounded text-[#FF2B55] bg-[#16171D] border border-white/[0.1] focus:ring-0 cursor-pointer"
            />
          </label>
        )}
        <span
          className="text-[11px] font-black uppercase tracking-[0.1em] px-2 py-0.5 rounded-full"
          style={{
            background: 'rgba(255,43,85,0.12)',
            color: '#ff8fa3',
          }}
        >
          {v.category ?? 'legacy'}
        </span>
        <span className="text-[#E1E2E6] text-[13px] font-bold">@{creatorLabel}</span>
        <span className="text-[11px] font-bold flex items-center gap-1" style={{ color: hls.color }}>
          <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ background: hls.color }} />
          {hls.text}
        </span>
        {!v.is_active && (
          <span className="text-[11px] font-black uppercase tracking-[0.1em] px-2 py-0.5 rounded-full bg-white/[0.08] text-[#8A8B91]">
            Hidden
          </span>
        )}
      </div>

      {v.caption && <div className="text-white text-[14px] font-semibold">“{v.caption}”</div>}
      {v.hashtags && v.hashtags.length > 0 && (
        <div className="text-[#8A8B91] text-[12px]">{v.hashtags.join(' ')}</div>
      )}
      <div className="text-[#8A8B91] text-[12px] font-mono truncate" title={v.direct_url}>
        {v.direct_url}
      </div>

      <div className="flex items-center gap-4 text-[#8A8B91] text-[12px]">
        <span className="flex items-center gap-1">
          <Eye size={13} /> {(v.views ?? 0).toLocaleString()}
        </span>
        <span className="flex items-center gap-1">
          <Heart size={13} /> {(v.likes ?? 0).toLocaleString()}
        </span>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggle(v.id, v.is_active)}
          className="px-3.5 py-1.5 rounded-[8px] text-[12px] font-bold text-[#E1E2E6] hover:text-white hover:bg-white/[0.08] disabled:opacity-50"
          style={{ background: '#16171D', border: '1px solid rgba(255,255,255,0.1)' }}
        >
          {v.is_active ? 'Hide' : 'Show'}
        </button>
        {!v.category &&
          (['girls'] as VideoCategory[]).map((g) => (
            <button
              key={g}
              type="button"
              disabled={assignBusy || busy}
              onClick={() => onAssign(v.id, g)}
              className="px-3.5 py-1.5 rounded-[8px] text-[12px] font-bold capitalize text-[#E1E2E6] hover:text-white hover:bg-white/[0.08] disabled:opacity-50"
              style={{ background: '#16171D', border: '1px solid rgba(255,43,85,0.4)' }}
              title={`Label this video ${g}`}
            >
              {g}
            </button>
          ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => onDelete(v.id)}
          aria-label="Delete video"
          className="p-2 rounded-[8px] text-[#8A8B91] hover:text-[#FF2B55] hover:bg-white/[0.06] disabled:opacity-50"
        >
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
});

type CategoryFilter = 'all' | VideoCategory | 'legacy';

export default function VideosPage() {
  const [videos, setVideos] = useState<VideoDocument[]>([]);
  const [creators, setCreators] = useState<CreatorDocument[]>([]);
  const [connected, setConnected] = useState(false);
  const [creatorFilter, setCreatorFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [assignId, setAssignId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [labelBusy, setLabelBusy] = useState(false);
  const [labelDone, setLabelDone] = useState<string | null>(null);

  useEffect(() => {
    const unsubs = [
      subscribeToVideos(
        (list) => {
          setVideos(list);
          setConnected(true);
        },
        () => setConnected(false)
      ),
      subscribeToCreators((list) => setCreators(list)),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos.filter((v) => {
      if (creatorFilter === 'unlinked') {
        if (v.creatorId) return false;
      } else if (creatorFilter !== 'all' && v.creatorId !== creatorFilter) {
        return false;
      }
      if (categoryFilter === 'legacy') {
        if (v.category) return false;
      } else if (categoryFilter !== 'all' && v.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = [v.caption ?? '', (v.hashtags ?? []).join(' '), v.direct_url, creatorName(v.creatorId, creators)]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [videos, creators, creatorFilter, categoryFilter, query]);

  // Legacy review queue: unlabeled videos + how many can auto-label from
  // their linked creator's explicit group.
  const legacyVideos = useMemo(() => videos.filter((v) => !v.category), [videos]);
  const autoLabelable = useMemo(() => {
    const byCreator = new Map(creators.map((c) => [c.id, c.category]));
    return legacyVideos.filter((v) => {
      const g = v.creatorId ? byCreator.get(v.creatorId) : undefined;
      return g === 'girls';
    });
  }, [legacyVideos, creators]);
  const groupCounts = useMemo(() => {
    let girls = 0;
    for (const v of videos) {
      if (v.category === 'girls') girls += 1;
    }
    return { girls, legacy: legacyVideos.length };
  }, [videos, legacyVideos]);

  const counts = useMemo(() => {
    const perCreator = new Map<string, number>();
    for (const v of videos) {
      const key = v.creatorId ?? 'unlinked';
      perCreator.set(key, (perCreator.get(key) ?? 0) + 1);
    }
    return perCreator;
  }, [videos]);

  const onToggle = async (id: string, current: boolean) => {
    setBusyId(id);
    try {
      await toggleVideoStatus(id, current);
    } finally {
      setBusyId(null);
    }
  };

  const onDelete = (id: string) => setConfirmId(id);

  const onAssign = async (id: string, category: VideoCategory) => {
    setAssignId(id);
    try {
      await updateVideoCategory(id, category);
    } finally {
      setAssignId(null);
    }
  };

  const toggleSelect = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedIds(new Set(filtered.map((v) => v.id)));
  };

  const clearSelection = () => setSelectedIds(new Set());

  const isAllSelected = filtered.length > 0 && filtered.every((v) => selectedIds.has(v.id));

  const onBulkDelete = async (ids: string[]) => {
    if (bulkBusy || ids.length === 0) return;
    if (!window.confirm(`Delete ${ids.length} video${ids.length === 1 ? '' : 's'}? This can't be undone.`))
      return;
    setBulkBusy(true);
    try {
      await deleteVideoDocs(ids);
      clearSelection();
    } finally {
      setBulkBusy(false);
    }
  };

  const onClearAll = async () => {
    if (bulkBusy || filtered.length === 0) return;
    if (
      !window.confirm(
        `Delete ALL ${filtered.length} video${filtered.length === 1 ? '' : 's'} matching the current filters? This can't be undone.`,
      )
    )
      return;
    setBulkBusy(true);
    try {
      await deleteVideoDocs(filtered.map((v) => v.id));
      clearSelection();
    } finally {
      setBulkBusy(false);
    }
  };

  // Bulk backfill: label every legacy video whose linked creator already has
  // an explicit group. Merge-safe single-field writes; the rest stay legacy
  // for manual review via the per-row buttons.
  const onAutoLabel = async () => {
    if (labelBusy || autoLabelable.length === 0) return;
    if (
      !window.confirm(
        `Label ${autoLabelable.length} video${autoLabelable.length === 1 ? '' : 's'} from their creators' groups? Unlinked/ungrouped videos stay legacy.`
      )
    )
      return;
    setLabelBusy(true);
    setLabelDone(null);
    const byCreator = new Map(creators.map((c) => [c.id, c.category]));
    let ok = 0;
    for (const v of autoLabelable) {
      const g = v.creatorId ? byCreator.get(v.creatorId) : undefined;
      if (g !== 'girls') continue;
      try {
        await updateVideoCategory(v.id, g);
        ok += 1;
      } catch {
        // Keep going — failures stay legacy for retry.
      }
    }
    setLabelBusy(false);
    setLabelDone(`${ok}/${autoLabelable.length} labeled from creator groups.`);
  };

  const confirmDelete = async () => {
    if (!confirmId) return;
    setBusyId(confirmId);
    try {
      await deleteVideoDoc(confirmId);
    } finally {
      setBusyId(null);
      setConfirmId(null);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-white text-[22px] font-extrabold tracking-tight">Videos</h1>
          <p className="text-[#8A8B91] text-[13px] mt-1">
            {connected
              ? `${filtered.length} of ${videos.length} video${videos.length === 1 ? '' : 's'} · live`
              : 'Connecting…'}
          </p>
        </div>
        <button
          type="button"
          disabled={bulkBusy || filtered.length === 0}
          onClick={onClearAll}
          className="px-4 py-2 rounded-[10px] text-[13px] font-bold text-[#E1E2E6] hover:text-white disabled:opacity-40 flex items-center gap-1.5"
          style={{ background: '#16171D', border: '1px solid rgba(255,255,255,0.1)' }}
        >
          {bulkBusy && <Loader2 size={13} className="animate-spin" />}
          Clear all ({filtered.length})
        </button>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-[240px_minmax(0,1fr)] items-start">
        {/* Filters */}
        <div className="rounded-[14px] p-4 grid gap-3 content-start min-w-0 w-full max-w-full" style={surface}>
          <div className="grid gap-1.5 min-w-0 max-w-full">
            <span className="text-[#E1E2E6] text-[12px] font-bold uppercase tracking-[0.1em]">Creator</span>
            <Dropdown
              ariaLabel="Filter by creator"
              value={creatorFilter}
              onChange={setCreatorFilter}
              options={[
                { value: 'all', label: 'All creators', count: videos.length },
                ...creators.map((c) => ({
                  value: c.id,
                  label: `@${c.username}`,
                  count: counts.get(c.id) ?? 0,
                })),
                { value: 'unlinked', label: 'Unlinked', count: counts.get('unlinked') ?? 0 },
              ]}
            />
          </div>

          <div className="grid gap-1.5 min-w-0 max-w-full">
            <span className="text-[#E1E2E6] text-[12px] font-bold uppercase tracking-[0.1em]">Group</span>
            <div className="flex gap-2 flex-wrap min-w-0">
              {(
                [
                  { value: 'all', label: 'All', count: videos.length },
                  { value: 'girls', label: 'Girls', count: groupCounts.girls },
                  { value: 'legacy', label: 'Legacy', count: groupCounts.legacy },
                ] as { value: CategoryFilter; label: string; count: number }[]
              ).map((g) => (
                <button
                  key={g.value}
                  type="button"
                  onClick={() => setCategoryFilter(g.value)}
                  aria-pressed={categoryFilter === g.value}
                  className="flex-1 min-w-0 px-3 py-2 rounded-[10px] text-[13px] font-bold capitalize truncate"
                  style={
                    categoryFilter === g.value
                      ? { background: '#FF2B55', color: '#fff' }
                      : { background: '#16171D', color: '#A1A2A7', border: '1px solid rgba(255,255,255,0.1)' }
                  }
                  title={`${g.count} videos`}
                >
                  {g.label} · {g.count}
                </button>
              ))}
            </div>
          </div>

          <label className="grid gap-1.5 min-w-0 max-w-full">
            <span className="text-[#E1E2E6] text-[12px] font-bold uppercase tracking-[0.1em]">Search</span>
            <div className="relative min-w-0 max-w-full">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8A8B91]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Caption, #tag, url…"
                className="w-full max-w-full min-w-0 pl-9 pr-3 py-2.5 rounded-[10px] text-white text-[13px] outline-none placeholder:text-[#8A8B91]"
                style={{ background: '#16171D', border: '1px solid rgba(255,255,255,0.1)' }}
              />
            </div>
          </label>
        </div>

        {/* List */}
        <div className="grid gap-3 content-start min-w-0 max-w-full">
          {selectedIds.size > 0 && (
            <div className="rounded-[14px] p-3 grid gap-2" style={surface}>
              <div className="flex items-center justify-between">
                <span className="text-[#E1E2E6] text-[13px] font-bold">
                  {selectedIds.size} video{selectedIds.size === 1 ? '' : 's'} selected
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={isAllSelected ? clearSelection : selectAll}
                    className="px-3 py-1.5 rounded-[8px] text-[12px] font-bold text-[#8A8B91] hover:text-white"
                    style={{ background: '#16171D', border: '1px solid rgba(255,255,255,0.1)' }}
                  >
                    {isAllSelected ? 'Deselect all' : 'Select all'}
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => onBulkDelete([...selectedIds])}
                    className="px-4 py-2 rounded-[10px] text-[13px] font-bold text-white disabled:opacity-60 flex items-center gap-1.5"
                    style={{ background: '#FF2B55' }}
                  >
                    {bulkBusy && <Loader2 size={13} className="animate-spin" />}
                    Delete selected
                  </button>
                </div>
              </div>
            </div>
          )}
          {legacyVideos.length > 0 && (
            <div className="rounded-[14px] p-4 grid gap-2" style={surface}>
              <div className="flex items-center gap-2 text-white text-[14px] font-bold">
                <Tags size={15} />
                {legacyVideos.length} unlabeled video{legacyVideos.length === 1 ? '' : 's'}
              </div>
              <p className="text-[#8A8B91] text-[13px]">
                {autoLabelable.length > 0
                  ? `${autoLabelable.length} can auto-label from their creators' groups. The rest need a manual pick below.`
                  : 'None link to a grouped creator — pick a group per video below.'}
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={labelBusy || autoLabelable.length === 0}
                  onClick={onAutoLabel}
                  className="px-4 py-2 rounded-[10px] text-[13px] font-bold text-white disabled:opacity-40 flex items-center gap-1.5"
                  style={{ background: '#FF2B55' }}
                >
                  {labelBusy && <Loader2 size={13} className="animate-spin" />}
                  {labelBusy ? 'Labeling…' : `Auto-label ${autoLabelable.length} from creators`}
                </button>
                <button
                  type="button"
                  onClick={() => setCategoryFilter('legacy')}
                  className="px-4 py-2 rounded-[10px] text-[13px] font-bold text-[#E1E2E6] hover:text-white"
                  style={{ background: '#16171D', border: '1px solid rgba(255,255,255,0.1)' }}
                >
                  Review queue
                </button>
                {labelDone && <span className="text-[#34d399] text-[12px] font-semibold">{labelDone}</span>}
              </div>
            </div>
          )}
          {filtered.length === 0 && connected ? (
            <div
              className="rounded-[14px] p-10 text-center text-[#8A8B91] text-[14px] flex flex-col items-center gap-2"
              style={surface}
            >
              <Clapperboard size={22} />
              No videos match these filters.
            </div>
          ) : (
            filtered.map((v) => (
              <VideoRow
                key={v.id}
                v={v}
                creatorLabel={creatorName(v.creatorId, creators)}
                onToggle={onToggle}
                onDelete={onDelete}
                onAssign={onAssign}
                onSelect={toggleSelect}
                selected={selectedIds.has(v.id)}
                busy={busyId === v.id}
                assignBusy={assignId === v.id}
              />
            ))
          )}
          {!connected && (
            <div className="flex items-center gap-2 text-[#8A8B91] text-[13px]">
              <Loader2 size={15} className="animate-spin" /> Loading videos…
            </div>
          )}
        </div>
      </div>

      {/* Delete confirm */}
      {confirmId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={() => setConfirmId(null)}
        >
          <div
            className="rounded-[14px] p-5 max-w-sm w-full"
            style={surface}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-white text-[16px] font-bold">Delete this video?</h2>
            <p className="text-[#8A8B91] text-[13px] mt-1">
              Removes the Firestore doc. The public feed stops showing it. This can’t be undone.
            </p>
            <div className="mt-4 flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setConfirmId(null)}
                className="px-4 py-2 rounded-[10px] text-[13px] font-bold text-[#E1E2E6] hover:text-white"
                style={{ background: '#16171D', border: '1px solid rgba(255,255,255,0.1)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={busyId === confirmId}
                className="px-4 py-2 rounded-[10px] text-[13px] font-bold text-white disabled:opacity-60 flex items-center gap-1.5"
                style={{ background: '#FF2B55' }}
              >
                {busyId === confirmId && <Loader2 size={13} className="animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
