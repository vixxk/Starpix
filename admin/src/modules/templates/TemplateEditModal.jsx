import React from 'react';
import ModalPortal from '../../components/ModalPortal';
import CanvasEditor from '../../components/CanvasEditor';
import MediaUploadZone from '../../components/MediaUploadZone';
import MultilingualNameModal from '../../components/MultilingualNameModal';
import { X, FloppyDisk, Globe } from '@phosphor-icons/react';
import { isVideoUrl, STANDARDIZED_FOOTERS } from './constants';

export default function TemplateEditModal({
  isOpen,
  editingTemplate,
  formData,
  setFormData,
  categories,
  isLangModalOpen,
  setIsLangModalOpen,
  onClose,
  onSave,
}) {
  const latestFooterRef = React.useRef(null);
  const [activeUploads, setActiveUploads] = React.useState(0);
  const handleUploadState = React.useCallback((busy) => {
    setActiveUploads((c) => Math.max(0, c + (busy ? 1 : -1)));
  }, []);
  const isUploading = activeUploads > 0;

  const handleAddFooter = () => {
    setFormData((prev) => ({
      ...prev,
      footers: [
        ...(prev.footers || []),
        {
          name: `Footer ${(prev.footers || []).length + 1}`,
          videoAsset: '',
          asset: '',
          thumbnail: '',
          heightPercent: 100,
          objectFit: 'cover',
          x: 0.5,
          y: 0.5,
          width: 1.0,
          height: 1.0,
          zIndex: 10,
          userPhotoPosition: {
            x: 0.787,
            y: 0.825,
            width: 0.35,
            height: 0.197,
            shape: 'circle',
            zIndex: 25,
          },
          userPhotoShape: 'circle',
          userNamePosition: {
            x: 0.54,
            y: 0.95,
            width: 0.32,
            height: 0.08,
            fontSize: 36,
            fontColor: '#111827',
            fontWeight: '900',
            textAlign: 'center',
            zIndex: 30,
          },
        },
      ],
    }));

    setTimeout(() => {
      if (latestFooterRef.current) {
        latestFooterRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
  };

  if (!isOpen) return null;

  return (
    <>
      <ModalPortal>
        <div className="modal-backdrop">
          <div className="modal-card max-w-4xl p-[4vw] sm:p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start sm:items-center justify-between gap-[3vw] sm:gap-3 border-b-2 border-ink pb-3 mb-[5vw] sm:mb-6">
              <h3 className="display text-[clamp(16px,4.8vw,20px)] sm:text-xl text-ink min-w-0">
                {editingTemplate ? 'EDIT STATUS TEMPLATE' : 'CREATE NEW STATUS TEMPLATE'}
              </h3>
              <button
                type="button"
                onClick={onClose}
                disabled={isUploading}
                className="btn-ghost p-[2.4vw] sm:p-1 text-ink shrink-0 max-lg:min-w-9 max-lg:min-h-9 disabled:opacity-40"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={onSave} className="space-y-[5vw] sm:space-y-6 min-w-0">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-[3.5vw] sm:gap-4">
                <div className="min-w-0">
                  <label className="field-label">Template Title (English) *</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="input flex-1 min-w-0"
                      placeholder="e.g. Mahadev Divine Blessings"
                    />
                    <button
                      type="button"
                      onClick={() => setIsLangModalOpen(true)}
                      className="btn-secondary px-3 py-2 flex items-center justify-center shrink-0"
                      title="Configure Title Translations"
                    >
                      <Globe className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="field-label">Category *</label>
                  <select
                    required
                    value={formData.categoryId}
                    onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                    className="select"
                  >
                    <option value="" disabled>Select Category</option>
                    {categories.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-[3.5vw] sm:gap-4">
                <div>
                  <label className="field-label">Access Tier</label>
                  <select
                    value={formData.accessType}
                    onChange={(e) => setFormData({ ...formData, accessType: e.target.value })}
                    className="select"
                  >
                    <option value="free">Free for All</option>
                    <option value="vip">VIP Subscription Only</option>
                    <option value="paid">Single Paid Purchase</option>
                  </select>
                </div>

                {formData.accessType === 'paid' && (
                  <div>
                    <label className="field-label">Unlock Price (₹ INR)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formData.price || ''}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^0-9]/g, '');
                        setFormData({ ...formData, price: cleaned === '' ? 0 : Number(cleaned) });
                      }}
                      className="input"
                      placeholder="e.g. 49"
                    />
                  </div>
                )}

                <div>
                  <label className="field-label">Template Type</label>
                  <select
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    className="select"
                  >
                    <option value="image">Photo Template</option>
                    <option value="video">Video Template</option>
                  </select>
                </div>

                <div>
                  <label className="field-label">Display Order (Lower = First)</label>
                  <input
                    type="number"
                    value={formData.order ?? 0}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setFormData({ ...formData, order: val, sortOrder: val });
                    }}
                    className="input"
                    placeholder="0"
                  />
                </div>
              </div>

              {/* Template Media Asset & Thumbnail Uploads */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-[3.5vw] sm:gap-4">
                <div className="min-w-0">
                  <MediaUploadZone
                    label="Template Media Asset (Image / Video) *"
                    value={formData.mainMedia || formData.previewAsset}
                    onChange={(url) =>
                      setFormData((prev) => {
                        const isVid = isVideoUrl(url);
                        return {
                          ...prev,
                          mainMedia: url,
                          previewAsset: url,
                          thumbnail: prev.thumbnail || (isVid ? '' : url),
                          type: url ? (isVid ? 'video' : 'image') : prev.type,
                          canvasConfig: {
                            ...prev.canvasConfig,
                            backgroundImage: url || prev.canvasConfig?.backgroundImage || '',
                          },
                        };
                      })
                    }
                    onUploadingChange={handleUploadState}
                    folder="templates"
                    accept="image/*,video/mp4,video/quicktime,video/webm,video/x-m4v"
                  />
                </div>

                <div className="min-w-0">
                  <MediaUploadZone
                    label="Template Thumbnail (Image)"
                    value={formData.thumbnail}
                    onChange={(url) =>
                      setFormData((prev) => ({
                        ...prev,
                        thumbnail: url,
                      }))
                    }
                    onUploadingChange={handleUploadState}
                    folder="templates"
                    accept="image/*"
                  />
                  <p className="text-xs text-ink-muted mt-1 font-mono">
                    Shown on the mobile Downloads page and in the Admin panel.
                  </p>
                </div>
              </div>

              {/* Canvas Configuration Block */}
              <div className="p-[3.5vw] sm:p-4 bg-paper-100 border-2 border-ink rounded-[2px] min-w-0">
                <h4 className="font-semibold text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink mb-3">Photo Layer Layout Configuration</h4>
                <CanvasEditor
                  value={formData.canvasConfig}
                  mainMedia={formData.mainMedia}
                  previewAsset={formData.previewAsset}
                  thumbnail={formData.thumbnail}
                  footers={formData.footers}
                  onFootersChange={(nextFooters) => setFormData((prev) => ({ ...prev, footers: nextFooters }))}
                  onChange={(config) => setFormData((prev) => ({ ...prev, canvasConfig: config }))}
                />
              </div>

              {/* Template Specific Footers */}
              <div className="p-[3.5vw] sm:p-4 bg-paper-100 border-2 border-ink rounded-[2px] space-y-4 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-[3vw] sm:gap-3">
                  <div className="min-w-0">
                    <h4 className="font-semibold text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink">Template Footers</h4>
                    <p className="text-[clamp(10px,3vw,11px)] sm:text-[11px] text-ink-mute">Standardized image overlays with pre-aligned user photo circle and text name</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-[2.5vw] sm:gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          footers: STANDARDIZED_FOOTERS.map((f) => ({ ...f })),
                        })
                      }
                      className="btn-secondary text-xs flex-1 sm:flex-none whitespace-nowrap"
                      title="Load the 4 standardized S3 footers"
                    >
                      ↺ Use Standard Footers
                    </button>
                    <button
                      type="button"
                      onClick={handleAddFooter}
                      className="btn-secondary text-xs flex-1 sm:flex-none whitespace-nowrap"
                    >
                      + Add Footer
                    </button>
                  </div>
                </div>

                {(formData.footers || []).length === 0 ? (
                  <p className="text-xs text-ink-mute italic">No footers added for this template yet.</p>
                ) : (
                  <div className="space-y-4">
                    {formData.footers.map((footerItem, idx) => (
                      <div
                        key={idx}
                        ref={idx === formData.footers.length - 1 ? latestFooterRef : null}
                        className="p-[3vw] sm:p-3 bg-white border border-ink/20 rounded-[2px] space-y-3 relative min-w-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-[2.5vw] sm:gap-3">
                          <div className="flex flex-wrap items-center gap-[2vw] sm:gap-2 flex-1 min-w-0">
                            <input
                              type="text"
                              value={footerItem.name}
                              onChange={(e) => {
                                const next = [...formData.footers];
                                next[idx].name = e.target.value;
                                setFormData({ ...formData, footers: next });
                              }}
                              placeholder="Footer Name (e.g. Cloud Footer)"
                              className="input py-1 max-lg:text-base text-xs font-bold flex-1 min-w-[140px] sm:min-w-0"
                            />
                            {footerItem.userNamePosition && (
                              <span className="badge bg-amber-100 text-amber-900 border-amber-300 text-[10px] whitespace-nowrap shrink-0">
                                📍 Custom Text Pos
                              </span>
                            )}
                            {(footerItem.userPhotoPosition || footerItem.userPhotoShape) && (
                              <span className="badge bg-sky-100 text-sky-900 border-sky-300 text-[10px] whitespace-nowrap shrink-0">
                                🖼️ Custom Shape ({footerItem.userPhotoShape || footerItem.userPhotoPosition?.shape || 'Custom'})
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = formData.footers.filter((_, i) => i !== idx);
                              setFormData({ ...formData, footers: next });
                            }}
                            className="text-red-600 text-xs hover:underline font-bold shrink-0 p-[1.5vw] sm:p-0"
                          >
                            Remove
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <MediaUploadZone
                            label="Footer Overlay Asset (.png / .mp4)"
                            value={footerItem.videoAsset || footerItem.asset}
                            onChange={(url) => {
                              const next = [...formData.footers];
                              next[idx].videoAsset = url;
                              next[idx].asset = url;
                              if (!next[idx].thumbnail && !isVideoUrl(url)) {
                                next[idx].thumbnail = url;
                              }
                              setFormData({ ...formData, footers: next });
                            }}
                            onUploadingChange={handleUploadState}
                            folder="footers"
                            accept="image/*,video/mp4,video/quicktime,video/webm,video/x-m4v"
                          />
                          <MediaUploadZone
                            label="Footer Thumbnail Image (App Box Selector)"
                            value={footerItem.thumbnail}
                            onChange={(url) => {
                              const next = [...formData.footers];
                              next[idx].thumbnail = url;
                              setFormData({ ...formData, footers: next });
                            }}
                            folder="footer-thumbnails"
                            accept="image/*"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="field-label text-[10px]">Height Coverage (%)</label>
                            <input
                              type="number"
                              min={10}
                              max={100}
                              value={footerItem.heightPercent || 40}
                              onChange={(e) => {
                                const next = [...formData.footers];
                                next[idx].heightPercent = Number(e.target.value);
                                setFormData({ ...formData, footers: next });
                              }}
                              className="input max-lg:text-base text-xs py-1"
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="field-label text-[10px]">Object Fit</label>
                            <select
                              value={footerItem.objectFit || 'contain'}
                              onChange={(e) => {
                                const next = [...formData.footers];
                                next[idx].objectFit = e.target.value;
                                setFormData({ ...formData, footers: next });
                              }}
                              className="select max-lg:text-base text-xs py-1"
                            >
                              <option value="contain">Contain (Leaves sides visible)</option>
                              <option value="cover">Cover (Full stretch)</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-[4vw] sm:gap-6 pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-[clamp(11px,3.2vw,12px)] sm:text-xs font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={formData.isPinned}
                    onChange={(e) => setFormData({ ...formData, isPinned: e.target.checked })}
                    className="w-4 h-4 max-lg:w-5 max-lg:h-5 accent-flame-500 rounded-[2px] shrink-0"
                  />
                  Pin to Top of Category
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[clamp(11px,3.2vw,12px)] sm:text-xs font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={formData.active}
                    onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                    className="w-4 h-4 max-lg:w-5 max-lg:h-5 accent-flame-500 rounded-[2px] shrink-0"
                  />
                  Published (Visible to Mobile App)
                </label>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-[3vw] sm:gap-3 pt-4 border-t border-paper-200">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isUploading}
                  className="btn-secondary w-full sm:w-auto disabled:opacity-50"
                >
                  Cancel
                </button>
                <button type="submit" disabled={isUploading} className="btn-primary w-full sm:w-auto disabled:opacity-50">
                  <FloppyDisk className="w-4 h-4" weight="fill" /> {isUploading ? 'Uploading Media…' : 'Save Template'}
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
        initialName={formData.name}
        initialTranslations={formData.nameTranslations}
        title="Status Template Title - Multilingual Settings"
        onSave={(updatedName, updatedTranslations) => {
          setFormData((prev) => ({
            ...prev,
            name: updatedName,
            nameTranslations: updatedTranslations,
          }));
        }}
      />
    </>
  );
}
