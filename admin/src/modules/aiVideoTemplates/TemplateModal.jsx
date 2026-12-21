import React, { useEffect, useState } from 'react';
import API from '../../services/api';
import ModalPortal from '../../components/ModalPortal';
import MediaUploadZone from '../../components/MediaUploadZone';
import MultilingualNameModal from '../../components/MultilingualNameModal';
import { IMAGE_AI_MODELS, VIDEO_AI_MODELS } from './constants';
import { X, FloppyDisk, Globe } from '@phosphor-icons/react';

export default function TemplateModal({
  isOpen,
  editingTemplate,
  formData,
  setFormData,
  isLangModalOpen,
  setIsLangModalOpen,
  onClose,
  onSave,
}) {
  const [categories, setCategories] = useState([]);
  const [activeUploads, setActiveUploads] = useState(0);
  const handleUploadState = React.useCallback((busy) => {
    setActiveUploads((c) => Math.max(0, c + (busy ? 1 : -1)));
  }, []);
  const isUploading = activeUploads > 0;

  useEffect(() => {
    API.get('/categories')
      .then((res) => {
        if (res.data?.data && Array.isArray(res.data.data)) {
          setCategories(res.data.data);
        }
      })
      .catch((err) => console.log('Error loading categories:', err));
  }, []);

  if (!isOpen) return null;

  return (
    <>
      <ModalPortal>
        <div className="fixed inset-0 z-[100] bg-ink/70 flex items-center justify-center p-[2.5vw] sm:p-4 overflow-y-auto">
          <div className="modal-card max-w-2xl w-full my-auto max-h-[92vh] max-lg:max-h-[95dvh] flex flex-col bg-paper-50 border-2 border-ink shadow-hard-lg rounded-[2px] overflow-hidden">
            {/* Modal Header */}
            <div className="px-[4vw] py-[3.5vw] sm:px-6 sm:py-4 border-b-2 border-ink flex items-center justify-between gap-3 bg-paper-100 shrink-0">
              <h3 className="display text-[clamp(15px,4.6vw,18px)] sm:text-xl text-ink min-w-0 leading-tight">
                {editingTemplate ? 'Edit AI Studio Template' : 'Add New AI Studio Template'}
              </h3>
              <button
                type="button"
                onClick={onClose}
                disabled={isUploading}
                className="p-[2.4vw] sm:p-1 text-ink-mute hover:text-ink hover:bg-paper-200 rounded-[2px] transition-colors shrink-0 disabled:opacity-40"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form with scrollable body and pinned footer */}
            <form onSubmit={onSave} className="flex flex-col flex-1 overflow-hidden min-h-0">
              <div className="p-[4.5vw] sm:p-6 space-y-[4vw] sm:space-y-4 overflow-y-auto flex-1 min-w-0">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-[3.5vw] sm:gap-4 [&>*]:min-w-0">
                  <div className="min-w-0">
                    <label className="label mb-1">Title (English) *</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={formData.title}
                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                        className="input flex-1 min-w-0"
                        placeholder="e.g. Heroic Warrior AI Video"
                      />
                      <button
                        type="button"
                        onClick={() => setIsLangModalOpen(true)}
                        className="btn-secondary px-2.5 shrink-0"
                        title="Configure Title Translations"
                      >
                        <Globe className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="label mb-1">Media Type *</label>
                    <select
                      value={formData.mediaType}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          mediaType: e.target.value,
                          aiModel: '',
                        })
                      }
                      className="select w-full"
                    >
                      <option value="video">Video (.mp4)</option>
                      <option value="image">Image (.png / .jpg)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="label mb-1">AI Face Swap Model</label>
                  <select
                    value={formData.aiModel || ''}
                    onChange={(e) => setFormData({ ...formData, aiModel: e.target.value })}
                    className="select w-full"
                  >
                    {(formData.mediaType === 'image' ? IMAGE_AI_MODELS : VIDEO_AI_MODELS).map((opt) => (
                      <option key={opt.value || 'auto'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[clamp(10px,2.8vw,11px)] sm:text-[11px] text-ink-mute mt-1">
                    {formData.mediaType === 'image'
                      ? 'Automatic fallback: Nano Banana Pro → Nano Banana 2.1 → Standard Face Swap'
                      : 'Single-person videos match face & outfit on a keyframe first, with automatic backup to PixVerse Swap.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-[3.5vw] sm:gap-4 [&>*]:min-w-0">
                  <div className="min-w-0">
                    <label className="label mb-1">Category</label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      className="select w-full"
                    >
                      {categories.length > 0 ? (
                        categories.map((c) => (
                          <option key={c._id || c.slug} value={c.name}>
                            {c.icon ? `${c.icon} ` : ''}{c.name}
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="Retro 80's">Retro 80's</option>
                          <option value="Today's Special">Today's Special</option>
                          <option value="Dance Video">Dance Video</option>
                          <option value="Bappa in 80's">Bappa in 80's</option>
                          <option value="Ganesh Chaturthi">Ganesh Chaturthi</option>
                          <option value="Devotional">Devotional</option>
                          <option value="Photography Video">Photography Video</option>
                          <option value="Motivation">Motivation</option>
                          <option value="Love">Love</option>
                          <option value="Birthday">Birthday</option>
                          <option value="Trending">Trending</option>
                        </>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="label mb-1">Required Faces / People *</label>
                    <select
                      value={formData.requiredPhotos}
                      onChange={(e) => {
                        const count = parseInt(e.target.value, 10) || 1;
                        setFormData({
                          ...formData,
                          requiredPhotos: count,
                        });
                      }}
                      className="select w-full font-semibold"
                    >
                      <option value={1}>👤 1 Person (Single Face)</option>
                      <option value={2}>👥 2 People (Couple / Duo Faces)</option>
                      <option value={3}>👥 3 People (Trio)</option>
                      <option value={4}>👥 4 People (Group)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-[3vw] sm:gap-3">
                  <MediaUploadZone
                    label={`Main Template ${formData.mediaType === 'image' ? 'Image' : 'Video'} *`}
                    value={formData.videoUrl}
                    onChange={(url) => setFormData({ ...formData, videoUrl: url })}
                    onUploadingChange={handleUploadState}
                    folder="ai-templates"
                    accept={formData.mediaType === 'image' ? 'image/*' : 'video/mp4,video/quicktime,video/webm,video/x-m4v,video/*'}
                  />
                  <MediaUploadZone
                    label="Poster Thumbnail Image (Optional)"
                    value={formData.thumbnailUrl || ''}
                    onChange={(url) => setFormData({ ...formData, thumbnailUrl: url })}
                    onUploadingChange={handleUploadState}
                    folder="ai-thumbnails"
                    accept="image/*"
                  />
                </div>

                <div>
                  <label className="label mb-1">Short Description</label>
                  <input
                    type="text"
                    value={formData.description || ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="input w-full"
                    placeholder="Brief description shown to users"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-[3vw] sm:gap-3 [&>*]:min-w-0">
                  <div>
                    <label className="label mb-1">Credits Required</label>
                    <input
                      type="number"
                      value={formData.creditsRequired}
                      onChange={(e) => setFormData({ ...formData, creditsRequired: parseInt(e.target.value, 10) || 0 })}
                      className="input w-full font-mono"
                    />
                  </div>

                  <div>
                    <label className="label mb-1">Duration (Secs)</label>
                    <input
                      type="number"
                      value={formData.durationSeconds}
                      onChange={(e) => setFormData({ ...formData, durationSeconds: parseInt(e.target.value, 10) || 0 })}
                      className="input w-full font-mono"
                    />
                  </div>

                  <div>
                    <label className="label mb-1">Sort Order</label>
                    <input
                      type="number"
                      value={formData.sortOrder}
                      onChange={(e) => setFormData({ ...formData, sortOrder: parseInt(e.target.value, 10) || 0 })}
                      className="input w-full font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-[3vw] sm:gap-3 [&>*]:min-w-0">
                  <div>
                    <label className="label mb-1">Uses (Total Generations)</label>
                    <input
                      type="number"
                      min="0"
                      value={formData.uses !== undefined ? formData.uses : 0}
                      onChange={(e) => setFormData({ ...formData, uses: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                      className="input w-full font-mono"
                    />
                  </div>

                  <div>
                    <label className="label mb-1">Views (Times Opened)</label>
                    <input
                      type="number"
                      min="0"
                      value={formData.views !== undefined ? formData.views : 0}
                      onChange={(e) => setFormData({ ...formData, views: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                      className="input w-full font-mono"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-ink pt-1">
                  <input
                    type="checkbox"
                    checked={formData.isActive !== false}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="w-4 h-4 accent-flame-500 rounded-[2px]"
                  />
                  Active (Visible in AI Trends on mobile app)
                </label>
              </div>

              {/* Fixed Footer */}
              <div className="px-[4vw] py-[3.5vw] sm:px-6 sm:py-4 bg-paper-100 border-t-2 border-ink flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-[3vw] sm:gap-3 shrink-0">
                <button type="button" onClick={onClose} disabled={isUploading} className="btn-secondary w-full sm:w-auto disabled:opacity-50">
                  Cancel
                </button>
                <button type="submit" disabled={isUploading} className="btn-primary flex items-center justify-center gap-2 w-full sm:w-auto disabled:opacity-50">
                  <FloppyDisk className="w-4 h-4" /> {isUploading ? 'Uploading Media…' : editingTemplate ? 'Save Changes' : 'Create AI Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </ModalPortal>

      {/* Multilingual Title Modal */}
      <MultilingualNameModal
        isOpen={isLangModalOpen}
        onClose={() => setIsLangModalOpen(false)}
        initialName={formData.title}
        initialTranslations={formData.titleTranslations}
        title="AI Studio Template Title - Multilingual Settings"
        onSave={(updatedName, updatedTranslations) => {
          setFormData((prev) => ({
            ...prev,
            title: updatedName,
            titleTranslations: updatedTranslations,
          }));
        }}
      />
    </>
  );
}
