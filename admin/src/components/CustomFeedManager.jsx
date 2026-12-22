import React, { useEffect, useState, useMemo } from 'react';
import API from '../services/api';
import { useToast } from '../context/ToastContext';
import { resolveMediaUrl } from '../utils/media';
import ConfirmModal from './ConfirmModal';
import {
  ListNumbers,
  ArrowUp,
  ArrowDown,
  Trash,
  Plus,
  MagnifyingGlass,
  CheckCircle,
  FloppyDisk,
  VideoCamera,
  ImageSquare,
  CrownSimple,
  Coins,
  X,
} from '@phosphor-icons/react';

const PRESET_COUNTS = [3, 5, 8, 10, 12, 15, 20];

const isVideoAsset = (item) =>
  item?.mediaType === 'video' || /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(item?.mainMedia || '');

const previewSrc = (item) => {
  const thumb = item?.thumbnail || '';
  if (thumb && !/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(thumb)) {
    return resolveMediaUrl(thumb);
  }
  const media = item?.mainMedia || '';
  if (media && !/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(media)) {
    return resolveMediaUrl(media);
  }
  return '';
};

export default function CustomFeedManager({ feedKey, title, subtitle }) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const [isActive, setIsActive] = useState(false);
  const [topCount, setTopCount] = useState(5);
  const [selectedIds, setSelectedIds] = useState([]);
  const [availableItems, setAvailableItems] = useState([]);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [updatedBy, setUpdatedBy] = useState('');
  const [staleRemovedCount, setStaleRemovedCount] = useState(0);

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'video' | 'image' | 'free' | 'vip'
  const [dragIndex, setDragIndex] = useState(null);
  const [pendingToggleState, setPendingToggleState] = useState(null); // null | true | false

  const fetchConfig = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await API.get(`/admin/feed-config/${feedKey}`);
      const data = res.data?.data;
      if (data) {
        const cfg = data.config || {};
        setIsActive(Boolean(cfg.isActive));
        setTopCount(Math.max(1, Math.min(50, Number(cfg.topCount) || 5)));
        setSelectedIds(Array.isArray(cfg.itemIds) ? cfg.itemIds : []);
        setUpdatedAt(cfg.updatedAt || null);
        setUpdatedBy(cfg.updatedBy || '');
        setStaleRemovedCount(Number(data.staleRemovedCount) || 0);
        setAvailableItems(Array.isArray(data.availableItems) ? data.availableItems : []);
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load custom feed settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedKey]);

  const itemMap = useMemo(() => {
    const m = new Map();
    for (const item of availableItems) m.set(String(item._id), item);
    return m;
  }, [availableItems]);

  const slotIndexMap = useMemo(() => {
    const m = new Map();
    selectedIds.slice(0, topCount).forEach((id, idx) => m.set(id, idx));
    return m;
  }, [selectedIds, topCount]);

  const filteredAvailable = useMemo(() => {
    const q = search.trim().toLowerCase();
    return availableItems.filter((item) => {
      if (filterType === 'video' && !isVideoAsset(item)) return false;
      if (filterType === 'image' && isVideoAsset(item)) return false;
      if (filterType === 'free' && item.accessType !== 'free') return false;
      if (filterType === 'vip' && item.accessType === 'free') return false;
      if (!q) return true;
      return (
        String(item.title || '').toLowerCase().includes(q) ||
        String(item.category || '').toLowerCase().includes(q)
      );
    });
  }, [availableItems, search, filterType]);

  const handleSetTopCount = (rawVal) => {
    const num = Math.floor(Number(rawVal));
    if (!Number.isFinite(num)) return;
    const clamped = Math.max(1, Math.min(50, num));
    setTopCount(clamped);
    setSelectedIds((prev) => prev.slice(0, clamped));
  };

  const handleAddItem = (id) => {
    const strId = String(id);
    if (slotIndexMap.has(strId)) return;
    setSelectedIds((prev) => {
      const next = prev.slice(0, topCount);
      if (next.length >= topCount) {
        toast.info(`All ${topCount} top slots are filled. Increase N or remove a slot first.`);
        return prev;
      }
      return [...next, strId];
    });
  };

  const handleRemoveSlot = (idx) => {
    setSelectedIds((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleMoveSlot = (from, to) => {
    if (to < 0 || to >= selectedIds.length || from === to) return;
    setSelectedIds((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const handleSave = async (overrideActive = isActive) => {
    const idsToSave = selectedIds.slice(0, topCount);
    if (overrideActive && idsToSave.length === 0) {
      toast.error('Add at least 1 template to the top feed before activating.');
      return;
    }
    setSaving(true);
    try {
      const res = await API.put(`/admin/feed-config/${feedKey}`, {
        isActive: overrideActive,
        topCount,
        itemIds: idsToSave,
      });
      const cfg = res.data?.data?.config;
      if (cfg) {
        setIsActive(Boolean(cfg.isActive));
        setTopCount(cfg.topCount);
        setSelectedIds(cfg.itemIds || []);
        setUpdatedAt(cfg.updatedAt || null);
        setUpdatedBy(cfg.updatedBy || '');
        setStaleRemovedCount(0);
      }
      setPendingToggleState(null);
      toast.success(res.data?.message || 'Custom feed saved');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save custom feed');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestToggle = () => {
    const nextState = !isActive;
    const idsToSave = selectedIds.slice(0, topCount);
    if (nextState && idsToSave.length === 0) {
      toast.error('Add at least 1 template to the top feed before activating.');
      return;
    }
    setPendingToggleState(nextState);
  };

  if (loading) {
    return (
      <div className="panel p-8 text-center">
        <div className="w-7 h-7 border-[3px] border-ink border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="font-mono text-xs uppercase text-ink-mute">Loading custom feed...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="panel p-8 text-center space-y-3 border-red-600">
        <p className="text-sm font-bold text-red-700">Failed to load custom feed</p>
        <p className="text-xs text-ink-mute">{error}</p>
        <button type="button" onClick={fetchConfig} className="btn-primary text-xs px-4 py-2">
          Retry
        </button>
      </div>
    );
  }

  const filledCount = Math.min(selectedIds.length, topCount);

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Top Control Bar: Status Toggle + Choose N + Save */}
      <div className="panel p-[4vw] sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ListNumbers className="w-5 h-5 text-flame-600 shrink-0" weight="bold" />
              <h3 className="display text-lg text-ink leading-none">{title}</h3>
              <span
                className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase border-2 rounded-[2px] ${
                  isActive
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-700'
                    : 'bg-paper-200 text-ink-mute border-ink/30'
                }`}
              >
                {isActive ? `ACTIVE · TOP ${filledCount}` : 'INACTIVE'}
              </span>
            </div>
            <p className="text-xs text-ink-mute">{subtitle}</p>
            {staleRemovedCount > 0 && (
              <p className="text-[11px] font-mono text-amber-800">
                Note: {staleRemovedCount} deleted/unpublished item(s) were skipped. Save to clean up.
              </p>
            )}
            {updatedAt && (
              <p className="text-[10px] font-mono text-ink-mute">
                Last saved {new Date(updatedAt).toLocaleString('en-IN')} {updatedBy ? `by ${updatedBy}` : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleRequestToggle}
              disabled={saving}
              className={`px-3.5 py-2 border-2 border-ink rounded-[2px] font-bold uppercase text-xs shadow-hard-sm transition-all flex items-center gap-2 ${
                isActive ? 'bg-emerald-500 text-white' : 'bg-paper-100 text-ink hover:bg-paper-200'
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-full border border-ink ${isActive ? 'bg-white' : 'bg-ink/30'}`} />
              {isActive ? 'Custom Feed: ON' : 'Custom Feed: OFF'}
            </button>

            <button
              type="button"
              onClick={() => handleSave(isActive)}
              disabled={saving}
              className="btn-primary text-xs px-4 py-2 flex items-center gap-2"
            >
              <FloppyDisk className="w-4 h-4" weight="bold" />
              {saving ? 'Saving...' : 'Save Feed'}
            </button>
          </div>
        </div>

        {/* Step 1: Pick N */}
        <div className="pt-3 border-t-2 border-ink/15 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="shrink-0">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
              Step 1 · Select Top N Results
            </p>
            <p className="text-[11px] text-ink-mute">
              Everything after slot #{topCount} stays in normal order.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            {PRESET_COUNTS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleSetTopCount(n)}
                className={`px-2.5 py-1.5 text-xs font-mono font-bold border-2 rounded-[2px] transition-all ${
                  topCount === n
                    ? 'bg-ink text-flame-400 border-ink shadow-hard-sm'
                    : 'bg-white text-ink border-ink/30 hover:border-ink'
                }`}
              >
                {n}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={50}
              value={topCount}
              onChange={(e) => handleSetTopCount(e.target.value)}
              aria-label="Custom top N count"
              className="input !py-1.5 !px-2.5 w-20 font-mono font-bold text-center text-xs"
            />
          </div>
        </div>
      </div>

      {/* Step 2: Two-column builder (Top N slots + Available picker) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
        {/* Left: Ordered Top N Slots */}
        <div className="lg:col-span-6 panel p-[4vw] sm:p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-ink/15">
            <div>
              <h4 className="font-bold text-sm text-ink uppercase tracking-wide">
                Step 2 · Top {topCount} Order ({filledCount}/{topCount} filled)
              </h4>
              <p className="text-[11px] text-ink-mute">Drag or use arrows to reorder.</p>
            </div>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-[10px] font-mono font-bold uppercase text-red-700 hover:underline flex items-center gap-1"
              >
                <X className="w-3 h-3" weight="bold" /> Clear All
              </button>
            )}
          </div>

          <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
            {Array.from({ length: topCount }).map((_, idx) => {
              const id = selectedIds[idx];
              const item = id ? itemMap.get(id) : null;
              const img = item ? previewSrc(item) : '';

              return (
                <div
                  key={`slot-${idx}`}
                  draggable={Boolean(item)}
                  onDragStart={() => item && setDragIndex(idx)}
                  onDragOver={(e) => {
                    if (dragIndex !== null && item) e.preventDefault();
                  }}
                  onDrop={() => {
                    if (dragIndex !== null && item && dragIndex !== idx) {
                      handleMoveSlot(dragIndex, idx);
                    }
                    setDragIndex(null);
                  }}
                  onDragEnd={() => setDragIndex(null)}
                  className={`flex items-center gap-2.5 p-2 border-2 rounded-[2px] transition-all min-w-0 ${
                    item
                      ? dragIndex === idx
                        ? 'bg-amber-50 border-flame-500 opacity-75'
                        : 'bg-white border-ink shadow-hard-sm cursor-grab active:cursor-grabbing'
                      : 'bg-paper-100 border-dashed border-ink/30'
                  }`}
                >
                  <div
                    className={`w-8 h-8 shrink-0 border-2 flex items-center justify-center font-mono font-bold text-xs rounded-[2px] ${
                      item ? 'bg-ink text-flame-400 border-ink' : 'bg-white text-ink-mute border-ink/20'
                    }`}
                  >
                    #{idx + 1}
                  </div>

                  {item ? (
                    <>
                      <div className="w-10 h-14 shrink-0 border border-ink/30 bg-ink rounded-[2px] overflow-hidden flex items-center justify-center">
                        {img ? (
                          <img src={img} alt={item.title} className="w-full h-full object-cover" />
                        ) : (
                          <VideoCamera className="w-4 h-4 text-paper-200" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-xs text-ink truncate">{item.title}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] font-mono text-ink-mute">
                          <span className="truncate max-w-[140px]">{item.category}</span>
                          <span>·</span>
                          <span className="uppercase">{isVideoAsset(item) ? 'Video' : 'Image'}</span>
                          <span>·</span>
                          {feedKey === 'ai_video' ? (
                            <span className="font-bold text-amber-800 inline-flex items-center gap-0.5">
                              <Coins className="w-2.5 h-2.5" weight="fill" />
                              {item.creditsRequired > 0 ? item.creditsRequired : 'Free'}
                            </span>
                          ) : (
                            <span className={`font-bold uppercase ${item.accessType === 'free' ? 'text-emerald-700' : 'text-amber-800'}`}>
                              {item.accessType}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveSlot(idx, idx - 1)}
                          disabled={idx === 0}
                          title="Move up"
                          className="p-1.5 border border-ink/40 bg-paper-50 hover:bg-ink hover:text-white disabled:opacity-30 rounded-[2px]"
                        >
                          <ArrowUp className="w-3.5 h-3.5" weight="bold" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveSlot(idx, idx + 1)}
                          disabled={idx >= selectedIds.length - 1}
                          title="Move down"
                          className="p-1.5 border border-ink/40 bg-paper-50 hover:bg-ink hover:text-white disabled:opacity-30 rounded-[2px]"
                        >
                          <ArrowDown className="w-3.5 h-3.5" weight="bold" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveSlot(idx)}
                          title="Remove from custom feed"
                          className="p-1.5 border border-red-400 bg-red-50 text-red-700 hover:bg-red-600 hover:text-white rounded-[2px]"
                        >
                          <Trash className="w-3.5 h-3.5" weight="bold" />
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-ink-mute font-mono">
                      Empty slot — click an item on the right to add here
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Available Catalog Picker */}
        <div className="lg:col-span-6 panel p-[4vw] sm:p-4 space-y-3 min-w-0">
          <div className="pb-2 border-b-2 border-ink/15 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-sm text-ink uppercase tracking-wide">
                Available Templates ({filteredAvailable.length})
              </h4>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <MagnifyingGlass className="w-4 h-4 text-ink-mute absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title or category..."
                  className="input pl-9 !py-2 text-xs"
                />
              </div>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="select !py-2 text-xs w-full sm:w-32"
              >
                <option value="all">All</option>
                <option value="video">Video</option>
                <option value="image">Image</option>
                <option value="free">Free</option>
                <option value="vip">{feedKey === 'ai_video' ? 'Paid Credits' : 'VIP / Paid'}</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 max-h-[510px] overflow-y-auto pr-1">
            {filteredAvailable.length === 0 ? (
              <p className="text-xs text-ink-mute font-mono text-center py-8">
                No matching active templates.
              </p>
            ) : (
              filteredAvailable.map((item) => {
                const img = previewSrc(item);
                const placedAt = slotIndexMap.get(String(item._id));
                const isPlaced = placedAt !== undefined;
                const isFull = selectedIds.length >= topCount;

                return (
                  <div
                    key={item._id}
                    className={`flex items-center gap-2.5 p-2 border-2 rounded-[2px] min-w-0 transition-all ${
                      isPlaced ? 'bg-emerald-50/70 border-emerald-600/50' : 'bg-white border-ink/25 hover:border-ink'
                    }`}
                  >
                    <div className="w-9 h-12 shrink-0 border border-ink/25 bg-ink rounded-[2px] overflow-hidden flex items-center justify-center">
                      {img ? (
                        <img src={img} alt={item.title} className="w-full h-full object-cover" />
                      ) : isVideoAsset(item) ? (
                        <VideoCamera className="w-4 h-4 text-paper-200" />
                      ) : (
                        <ImageSquare className="w-4 h-4 text-paper-200" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-xs text-ink truncate">{item.title}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] font-mono text-ink-mute">
                        <span className="truncate max-w-[130px]">{item.category}</span>
                        <span>·</span>
                        <span className="uppercase">{isVideoAsset(item) ? 'Video' : 'Image'}</span>
                        <span>·</span>
                        {feedKey === 'ai_video' ? (
                          <span className="font-bold text-amber-800">
                            {item.creditsRequired > 0 ? `${item.creditsRequired} cr` : 'Free'}
                          </span>
                        ) : item.accessType === 'free' ? (
                          <span className="text-emerald-700 font-bold">FREE</span>
                        ) : (
                          <span className="text-amber-800 font-bold inline-flex items-center gap-0.5">
                            <CrownSimple className="w-2.5 h-2.5" weight="fill" /> {item.accessType.toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>

                    {isPlaced ? (
                      <span className="px-2 py-1 text-[10px] font-mono font-bold uppercase bg-emerald-100 text-emerald-900 border border-emerald-700 rounded-[2px] inline-flex items-center gap-1 shrink-0">
                        <CheckCircle className="w-3 h-3" weight="fill" /> #{placedAt + 1}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAddItem(item._id)}
                        disabled={isFull}
                        className="px-2.5 py-1.5 text-[10px] font-mono font-bold uppercase border-2 border-ink bg-amber-300 hover:bg-amber-200 disabled:opacity-40 text-ink rounded-[2px] inline-flex items-center gap-1 shrink-0"
                      >
                        <Plus className="w-3 h-3" weight="bold" />
                        {isFull ? 'Full' : `Add #${selectedIds.length + 1}`}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={pendingToggleState !== null}
        title={pendingToggleState ? 'Turn Custom Feed ON?' : 'Turn Custom Feed OFF?'}
        message={
          pendingToggleState
            ? `All users will immediately see your top ${filledCount} selected template(s) first. Remaining templates stay below in their normal order.`
            : 'All users will immediately return to default feed ordering. Your selected slots will remain saved for later.'
        }
        confirmText={pendingToggleState ? 'Turn ON' : 'Turn OFF'}
        cancelText="Cancel"
        danger={pendingToggleState === false}
        loading={saving}
        onClose={() => {
          if (!saving) setPendingToggleState(null);
        }}
        onConfirm={() => handleSave(Boolean(pendingToggleState))}
      />
    </div>
  );
}

