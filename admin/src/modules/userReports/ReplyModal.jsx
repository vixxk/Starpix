import React from 'react';
import ModalPortal from '../../components/ModalPortal';
import { resolveMediaUrl } from '../../utils/media';
import {
  X,
  Sparkle,
  ArrowSquareOut,
  ArrowClockwise,
  NotePencil,
  FloppyDisk,
} from '@phosphor-icons/react';

export default function ReplyModal({
  isOpen,
  report,
  replyStatus,
  setReplyStatus,
  replyMessage,
  setReplyMessage,
  saving,
  onClose,
  onSave,
  onOpenTemplate,
  onOpenUserPhoto,
}) {
  if (!isOpen || !report) return null;

  return (
    <ModalPortal>
      <div className="modal-backdrop">
        <div className="modal-card max-w-lg p-[4.5vw] sm:p-6 space-y-[4vw] sm:space-y-4 overflow-y-auto">
          <div className="flex items-start sm:items-center justify-between gap-3 border-b-2 border-ink pb-3">
            <h3 className="display text-[clamp(14px,4.4vw,16px)] sm:text-base text-ink flex items-center gap-2 min-w-0">
              <NotePencil className="w-5 h-5 text-flame-500 shrink-0" weight="duotone" />
              REVIEW & NOTES
            </h3>
            <button
              onClick={onClose}
              className="btn-ghost p-[2.4vw] sm:p-1 text-ink shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Details summary */}
          <div className="p-[3.5vw] sm:p-3 bg-paper-100 border border-ink/20 text-[clamp(11px,3.2vw,12px)] sm:text-xs space-y-2 rounded-[2px] min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <span className="label">Submitted By</span>
              <div className="flex items-center gap-2 min-w-0">
                {report.userId?.profilePhoto ? (
                  <img
                    src={resolveMediaUrl(report.userId.profilePhoto)}
                    alt={report.userId?.name || 'User'}
                    className="w-[8vw] h-[8vw] max-w-7 max-h-7 min-w-7 min-h-7 sm:w-7 sm:h-7 rounded-full object-cover border border-paper-300 shadow-sm shrink-0 bg-ink cursor-pointer hover:ring-2 hover:ring-flame-500 transition-all"
                    title="Click to view full photo"
                    onClick={() =>
                      onOpenUserPhoto({
                        name: report.userId?.name || 'User',
                        photo: resolveMediaUrl(report.userId.profilePhoto),
                        phone: report.userId?.phoneNumber,
                      })
                    }
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                      if (e.currentTarget.nextElementSibling) {
                        e.currentTarget.nextElementSibling.style.display = 'flex';
                      }
                    }}
                  />
                ) : null}
                <div
                  style={{ display: report.userId?.profilePhoto ? 'none' : 'flex' }}
                  className="w-[8vw] h-[8vw] max-w-7 max-h-7 min-w-7 min-h-7 sm:w-7 sm:h-7 rounded-full bg-ink text-flame-400 border border-ink flex items-center justify-center font-display text-[10px] font-bold shrink-0 shadow-sm"
                >
                  {(report.userId?.name || 'U').substring(0, 1).toUpperCase()}
                </div>
                <span className="font-bold text-ink truncate max-w-[58vw] sm:max-w-none">
                  {report.userId?.name || 'Unknown'} ({report.userId?.phoneNumber || 'N/A'})
                </span>
              </div>
            </div>
            {report.type === 'template' && report.templateId && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1 border-t border-ink/10">
                <span className="label">Target Template</span>
                <button
                  type="button"
                  onClick={() => onOpenTemplate(report.templateId)}
                  className="font-bold text-flame-600 hover:underline flex items-center gap-1 min-w-0"
                >
                  <Sparkle className="w-3 h-3 text-flame-600 shrink-0" />
                  <span className="truncate max-w-[52vw] sm:max-w-none">{report.templateId.name || 'View Template'}</span>
                  <ArrowSquareOut className="w-3 h-3 shrink-0" />
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1 border-t border-ink/10">
              <span className="label">Reason</span>
              <span className="font-bold text-flame-600 break-words text-right max-w-[62vw] sm:max-w-none">{report.reason}</span>
            </div>
            {report.description && (
              <div>
                <span className="label block mb-1">User Note</span>
                <p className="text-ink bg-white p-2.5 border border-ink/20 font-medium">
                  {report.description}
                </p>
              </div>
            )}
          </div>

          {/* Status Selector */}
          <div>
            <label className="field-label uppercase font-mono text-[10px] tracking-wider text-ink-mute mb-1.5">
              Update Status
            </label>
            <div className="grid grid-cols-2 gap-[2.5vw] sm:gap-2 [&>*]:min-w-0">
              {[
                { key: 'pending', label: 'Pending Review' },
                { key: 'in_progress', label: 'Working On It' },
                { key: 'resolved', label: 'Resolved' },
                { key: 'rejected', label: 'Rejected' },
              ].map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setReplyStatus(st.key)}
                  className={`btn py-2 max-lg:py-[3vw] text-xs max-lg:text-[clamp(11px,3vw,12px)] transition-all whitespace-nowrap ${
                    replyStatus === st.key
                      ? 'btn-primary'
                      : 'btn-secondary'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Admin Notes Input */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="field-label uppercase font-mono text-[10px] tracking-wider text-ink-mute max-lg:!mb-0">
                Admin Notes (Internal only)
              </label>
              <span className="text-[10px] font-mono text-ink-mute">Not sent to user</span>
            </div>
            <textarea
              value={replyMessage}
              onChange={(e) => setReplyMessage(e.target.value)}
              rows={4}
              placeholder="Enter internal admin notes, investigation details, or resolution remarks..."
              className="textarea"
            />
          </div>

          {/* Modal Actions */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-[3vw] sm:gap-2.5 pt-3 border-t-2 border-ink">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary w-full sm:w-auto"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onSave}
              className="btn-primary w-full sm:w-auto justify-center"
            >
              {saving ? (
                <ArrowClockwise className="w-4 h-4 animate-spin" />
              ) : (
                <FloppyDisk className="w-4 h-4" weight="bold" />
              )}
              Save Notes
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
