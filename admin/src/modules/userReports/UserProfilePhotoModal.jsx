import React from 'react';
import ModalPortal from '../../components/ModalPortal';
import { X, ArrowSquareOut } from '@phosphor-icons/react';

export default function UserProfilePhotoModal({ selectedPhotoUser, onClose }) {
  if (!selectedPhotoUser) return null;

  return (
    <ModalPortal>
      <div className="modal-backdrop" onClick={onClose}>
        <div
          className="modal-card max-w-sm p-[4.5vw] sm:p-5 space-y-[4vw] sm:space-y-4 text-center overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-3 border-b-2 border-ink pb-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-[9vw] h-[9vw] max-w-8 max-h-8 min-w-8 min-h-8 sm:w-8 sm:h-8 rounded-full bg-ink text-flame-400 border border-ink flex items-center justify-center font-bold text-xs font-display shrink-0">
                {(selectedPhotoUser.name || 'U').substring(0, 1).toUpperCase()}
              </div>
              <div className="text-left min-w-0">
                <h3 className="display text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink truncate max-w-[48vw] sm:max-w-[200px]">
                  {selectedPhotoUser.name || 'User Photo'}
                </h3>
                {selectedPhotoUser.phone && (
                  <p className="font-mono text-[10px] text-ink-mute truncate max-w-[48vw] sm:max-w-none">{selectedPhotoUser.phone}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost p-[2.4vw] sm:p-1 text-ink shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="p-2 bg-paper-100 border-2 border-ink shadow-hard-sm rounded flex items-center justify-center overflow-hidden">
            <img
              src={selectedPhotoUser.photo}
              alt={selectedPhotoUser.name || 'User Profile Photo'}
              className="max-h-[72vw] sm:max-h-72 max-w-full w-full object-contain rounded bg-night-950"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[clamp(11px,3.2vw,12px)] sm:text-xs pt-1">
            <span className="font-mono text-[11px] text-ink-mute">Profile Picture</span>
            <a
              href={selectedPhotoUser.photo}
              target="_blank"
              rel="noopener noreferrer"
              className="text-flame-600 hover:underline flex items-center gap-1 font-bold"
            >
              Open Original <ArrowSquareOut className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
