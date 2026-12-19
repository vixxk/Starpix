import React, { useEffect, useState } from 'react';
import API from '../services/api';
import PageHead from '../components/PageHead';
import ConfirmModal from '../components/ConfirmModal';
import ModalPortal from '../components/ModalPortal';
import MediaUploadZone from '../components/MediaUploadZone';
import { GridSkeleton } from '../components/Skeleton';
import { useToast } from '../context/ToastContext';
import {
  FolderSimple,
  Plus,
  PencilSimple,
  Trash,
  X,
  FloppyDisk,
  Star,
  HashStraight,
  Sparkle,
  Globe,
  ArrowUp,
  ArrowDown,
} from '@phosphor-icons/react';
import MultilingualNameModal from '../components/MultilingualNameModal';
import DateFilterBar from '../components/DateFilterBar';
import PrintHeader from '../components/PrintHeader';
import { printFilteredPage } from '../utils/print';
import { DEFAULT_DATE_FILTER, getDateFilterParams, formatDateFilterSummary } from '../utils/dateFilter';
import { Printer } from '@phosphor-icons/react';

// Preset emoji set for category icons — matches the categories used across the app
const CATEGORY_ICONS = [
  '✨', '🔥', '❤️', '💖', '🕉️', '🙏', '🎂', '🎁',
  '💬', '🎉', '🎊', '🎄', '🪔', '😂', '⭐', '🌟',
  '🌅', '☀️', '🌙', '🌈', '😎', '😍', '💪', '🚀',
  '🌸', '🌺', '🌹', '🍀', '👑', '💎', '🏆', '⚡',
];

// Strip the FE0F variation selector so '❤' matches the '❤️' preset when comparing
const normalizeEmoji = (s) => (s || '').replace(/\uFE0F/g, '');

export default function Categories() {
  const { toast } = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);

  const handleMoveOrder = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;

    const newCategories = [...categories];
    const [moved] = newCategories.splice(index, 1);
    newCategories.splice(targetIndex, 0, moved);

    const reorderedWithNumbers = newCategories.map((c, i) => ({
      ...c,
      sortOrder: i + 1,
    }));

    setCategories(reorderedWithNumbers);
    setReordering(true);

    try {
      const orderedIds = reorderedWithNumbers.map((c) => c._id);
      try {
        await API.post('/categories/reorder', { orderedIds });
      } catch (postErr) {
        // Fallback: update sortOrder via PUT /categories/:id in case backend hasn't restarted yet
        await Promise.all(
          reorderedWithNumbers.map((c) => API.put(`/categories/${c._id}`, { sortOrder: c.sortOrder }))
        );
      }
      toast.success(`Moved "${moved.name}" ${direction < 0 ? 'up' : 'down'}`);
    } catch (err) {
      toast.error('Failed to update category order');
      fetchCategories();
    } finally {
      setReordering(false);
    }
  };

  const handleSeedCategories = async () => {
    setSeeding(true);
    try {
      const res = await API.post('/categories/seed');
      toast.success(res.data?.message || '12 categories seeded successfully!');
      fetchCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error seeding categories');
    } finally {
      setSeeding(false);
    }
  };

  const [isLangModalOpen, setIsLangModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    nameTranslations: {},
    icon: '✨',
    thumbnail: '',
    description: '',
    sortOrder: 0,
    featured: false,
    active: true,
  });

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [dateFilter, setDateFilter] = useState({ ...DEFAULT_DATE_FILTER });

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const params = getDateFilterParams(dateFilter);
      const res = await API.get('/categories', { params });
      const cats = Array.isArray(res.data?.data) ? res.data.data : [];
      cats.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      setCategories(cats);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFilter]);

  const handleOpenCreate = () => {
    setEditingCategory(null);
    setFormData({
      name: '',
      nameTranslations: {},
      icon: '✨',
      thumbnail: '',
      description: '',
      sortOrder: categories.length + 1,
      featured: false,
      active: true,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (c) => {
    setEditingCategory(c);
    setFormData({
      name: c.name,
      nameTranslations: c.nameTranslations || {},
      icon: c.icon || '✨',
      thumbnail: c.thumbnail || '',
      description: c.description || '',
      sortOrder: c.sortOrder || 0,
      featured: c.featured || false,
      active: c.active !== undefined ? c.active : true,
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editingCategory) {
        await API.put(`/categories/${editingCategory._id}`, formData);
      } else {
        await API.post('/categories', formData);
      }
      setIsModalOpen(false);
      fetchCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error Saving category');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await API.delete(`/categories/${deleteTarget._id}`);
      toast.success('Category deleted successfully');
      setDeleteTarget(null);
      fetchCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error deleting category');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-[4vw] sm:space-y-5">
      <div className="print:hidden space-y-[4vw] sm:space-y-5">
        <PageHead
          icon={<FolderSimple className="w-6 h-6" weight="duotone" />}
          title="Categories"
          subtitle={`${categories.length} content groupings`}
          actions={
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-[2.5vw] sm:gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => printFilteredPage('landscape')}
                disabled={loading || categories.length === 0}
                className="btn-secondary w-full sm:w-auto"
              >
                <Printer className="w-4 h-4" weight="bold" /> Print
              </button>
              <button onClick={handleOpenCreate} className="btn-primary w-full sm:w-auto">
                <Plus className="w-4 h-4" weight="bold" /> Add Category
              </button>
            </div>
          }
        />

        <div className="panel p-[3vw] sm:p-4">
          <DateFilterBar value={dateFilter} onChange={setDateFilter} compact />
        </div>
      </div>

      <div id="page-print-area" className="space-y-[4vw] sm:space-y-5 min-w-0">
        <PrintHeader
          title="Categories"
          subtitle="Filtered content groupings"
          filters={[{ label: 'Date', value: formatDateFilterSummary(dateFilter) }]}
          count={categories.length}
        />

      {loading ? (
        <GridSkeleton count={8} />
      ) : categories.length === 0 ? (
        <div className="panel p-[8vw] sm:p-12 text-center">
          <FolderSimple className="w-8 h-8 text-paper-400 mx-auto mb-2" />
          <p className="text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink-mute font-medium">No categories match the selected date filter</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-[3vw] sm:gap-4 lg:gap-5">
          {categories.map((c, idx) => (
            <div key={c._id} className="panel panel-hover p-[3vw] sm:p-5 flex flex-col justify-between anim min-w-0">
              <div className="min-w-0">
                <div className="flex items-center justify-between mb-[2.5vw] sm:mb-4 gap-1 min-w-0">
                  <span className="w-[9vw] h-[9vw] max-w-12 max-h-12 min-w-8 min-h-8 sm:w-12 sm:h-12 bg-paper-100 border-2 border-ink flex items-center justify-center text-[clamp(16px,5vw,20px)] sm:text-2xl shrink-0">
                    {c.icon}
                  </span>
                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <span className="text-[9px] sm:text-[11px] font-mono font-bold text-flame-700 bg-flame-500/10 border border-flame-500/30 px-1 sm:px-2 py-0.5 rounded-[2px] whitespace-nowrap">
                      {c.templateCount || 0} <span className="hidden sm:inline">Templates</span><span className="sm:hidden">T</span>
                    </span>
                    {c.featured && (
                      <span className="badge badge-amber text-[9px] sm:text-xs px-1 sm:px-2">
                        <Star className="w-2.5 h-2.5 sm:w-3 sm:h-3" weight="fill" />
                        <span className="hidden sm:inline">Featured</span>
                      </span>
                    )}
                  </div>
                </div>
                <h4 className="display font-bold text-ink text-[clamp(11px,3.6vw,14px)] sm:text-base truncate mt-1 sm:mt-0">{c.name}</h4>
                <p className="text-[clamp(8.5px,2.6vw,10px)] sm:text-[11px] text-ink-mute font-mono mt-0.5 flex items-center gap-0.5 sm:gap-1 truncate">
                  <HashStraight className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" /> <span className="truncate">{c.slug}</span>
                </p>
                <p className="block text-[10px] sm:text-xs text-ink-soft mt-1.5 sm:mt-2.5 line-clamp-2 sm:min-h-[2rem]">{c.description || 'No description'}</p>
              </div>

              <div className="mt-[3vw] sm:mt-5 pt-2 sm:pt-4 border-t border-paper-200 flex items-center justify-between gap-1 print:hidden min-w-0">
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[10px] sm:text-xs font-mono font-bold bg-paper-100 border border-paper-300 px-1.5 py-0.5 rounded-[2px] text-ink" title="Display Order Index">
                    #{idx + 1}
                  </span>
                  <div className="flex items-center">
                    <button
                      type="button"
                      disabled={idx === 0 || reordering}
                      onClick={() => handleMoveOrder(idx, -1)}
                      className="p-[2vw] sm:p-1.5 text-ink-mute hover:text-flame-600 hover:bg-flame-500/10 rounded-[2px] transition-colors disabled:opacity-25 disabled:cursor-not-allowed"
                      title="Move Up"
                      aria-label="Move Up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" weight="bold" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === categories.length - 1 || reordering}
                      onClick={() => handleMoveOrder(idx, 1)}
                      className="p-[2vw] sm:p-1.5 text-ink-mute hover:text-flame-600 hover:bg-flame-500/10 rounded-[2px] transition-colors disabled:opacity-25 disabled:cursor-not-allowed"
                      title="Move Down"
                      aria-label="Move Down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" weight="bold" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
                  <button onClick={() => handleOpenEdit(c)} className="p-[2.2vw] sm:p-2 text-ink-mute hover:text-flame-600 hover:bg-flame-500/10 rounded-[2px] transition-colors" title="Edit" aria-label="Edit category">
                    <PencilSimple className="w-3.5 h-3.5 sm:w-4 sm:h-4" weight="duotone" />
                  </button>
                  <button onClick={() => setDeleteTarget(c)} className="p-[2.2vw] sm:p-2 text-ink-mute hover:text-red-600 hover:bg-red-500/10 rounded-[2px] transition-colors" title="Delete" aria-label="Delete category">
                    <Trash className="w-3.5 h-3.5 sm:w-4 sm:h-4" weight="duotone" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      </div>

      {isModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] bg-ink/70 flex items-center justify-center p-[2.5vw] sm:p-4 overflow-y-auto">
          <div className="modal-card max-w-md">
            <div className="px-[4.5vw] py-[3.5vw] sm:px-6 sm:py-4 border-b border-paper-200 flex items-center justify-between gap-3 bg-paper-50">
              <h3 className="display font-bold text-ink text-[clamp(15px,4.6vw,18px)] sm:text-lg min-w-0">
                {editingCategory ? 'Edit Category' : 'Create Category'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="p-[2.4vw] sm:p-1.5 text-ink-mute hover:text-ink hover:bg-paper-100 rounded-[2px] shrink-0" aria-label="Close">
                <X className="w-5 h-5" weight="bold" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-[4.5vw] sm:p-6 space-y-[4vw] sm:space-y-4 overflow-y-auto min-w-0">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="field-label mb-0">Category Name</label>
                  <button
                    type="button"
                    onClick={() => setIsLangModalOpen(true)}
                    className="text-[11px] font-bold text-flame-700 hover:text-flame-800 flex items-center gap-1 bg-flame-500/15 hover:bg-flame-500/25 px-2 py-0.5 rounded-[2px] transition-colors border border-flame-500/30 cursor-pointer"
                    title="Set localized texts for supported languages"
                  >
                    <Globe className="w-3.5 h-3.5" weight="bold" />
                    Languages / Translation 🌐
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onClick={() => setIsLangModalOpen(true)}
                  onChange={(e) => {
                    const newName = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      name: newName,
                    }));
                  }}
                  className="input cursor-pointer hover:border-flame-500"
                  placeholder="e.g. Motivation (Click to open language popup)"
                />
                <p className="text-[10px] text-ink-mute mt-1">
                  💡 Click on the input or button above to configure localized names for English, Hindi, Marathi, etc.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-[3vw] sm:gap-4 [&>*]:min-w-0">
                <div className="min-w-0">
                  <label className="field-label">Icon Emoji</label>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-[10vw] h-[10vw] max-w-10 max-h-10 min-w-9 min-h-9 sm:w-10 sm:h-10 shrink-0 bg-paper-100 border-2 border-ink flex items-center justify-center text-xl">
                      {formData.icon || '✨'}
                    </span>
                    <input
                      type="text"
                      maxLength={4}
                      value={formData.icon}
                      onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                      className="input min-w-0"
                    />
                  </div>
                </div>
                <div className="min-w-0">
                  <label className="field-label">Display Sort Order</label>
                  <input
                    type="number"
                    value={formData.sortOrder}
                    onChange={(e) => setFormData({ ...formData, sortOrder: Number(e.target.value) })}
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label className="field-label">Quick Preset Icon</label>
                <div className="flex flex-wrap gap-1.5 p-2 bg-paper-100 border-2 border-ink rounded-[2px] max-h-28 overflow-y-auto">
                  {CATEGORY_ICONS.map((emoji, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setFormData({ ...formData, icon: emoji })}
                      className={`w-[8vw] h-[8vw] max-w-7 max-h-7 min-w-7 min-h-7 sm:w-7 sm:h-7 flex items-center justify-center text-base rounded-[2px] transition-transform active:scale-95 ${
                        normalizeEmoji(formData.icon) === normalizeEmoji(emoji)
                          ? 'bg-flame-500 border border-ink text-white'
                          : 'hover:bg-paper-200'
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="field-label">Description</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="textarea"
                  placeholder="Brief summary of this content grouping..."
                />
              </div>

              <MediaUploadZone
                label="Category Header / Cover Image"
                value={formData.thumbnail}
                onChange={(url) => setFormData({ ...formData, thumbnail: url })}
                folder="categories"
                accept="image/*"
              />

              <div className="flex flex-wrap items-center gap-[4vw] sm:gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-[clamp(11px,3.2vw,12px)] sm:text-xs font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={formData.featured}
                    onChange={(e) => setFormData({ ...formData, featured: e.target.checked })}
                    className="w-4 h-4 max-lg:w-5 max-lg:h-5 accent-flame-500 rounded-[2px] shrink-0"
                  />
                  Featured Section
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[clamp(11px,3.2vw,12px)] sm:text-xs font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={formData.active}
                    onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                    className="w-4 h-4 max-lg:w-5 max-lg:h-5 accent-flame-500 rounded-[2px] shrink-0"
                  />
                  Active
                </label>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-[3vw] sm:gap-3 pt-4 border-t border-paper-200">
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn-secondary w-full sm:w-auto">
                  Cancel
                </button>
                <button type="submit" className="btn-primary w-full sm:w-auto justify-center">
                  <FloppyDisk className="w-4 h-4" weight="fill" /> Save
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Themed Confirm Delete Modal */}
      <ConfirmModal
        isOpen={deleteTarget !== null}
        title="Delete Category"
        message={`Are you sure you want to delete category "${deleteTarget?.name || 'this item'}"?`}
        confirmText="Delete Category"
        danger={true}
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
      {/* Multilingual Name Modal */}
      <MultilingualNameModal
        isOpen={isLangModalOpen}
        onClose={() => setIsLangModalOpen(false)}
        initialName={formData.name}
        initialTranslations={formData.nameTranslations}
        title="Category Name - Multilingual Settings"
        onSave={(updatedName, updatedTranslations) => {
          setFormData((prev) => ({
            ...prev,
            name: updatedName,
            nameTranslations: updatedTranslations,
          }));
        }}
      />
    </div>
  );
}