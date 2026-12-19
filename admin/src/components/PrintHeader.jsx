import React from 'react';
import { BRAND } from '../config/brand';

/**
 * Print-only header rendered inside `#page-print-area` so every printed admin
 * screen shows clean brand identity, active filters, record count, and timestamp.
 */
export default function PrintHeader({ title, subtitle = '', filters = [], count }) {
  const activeFilters = (filters || []).filter(Boolean);
  const generatedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="hidden print:block mb-4 pb-3 border-b-2 border-ink">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src={BRAND.logoPath}
            alt={BRAND.name}
            className="w-9 h-9 border-2 border-ink rounded-[2px] object-cover bg-paper-100"
          />
          <div>
            <p className="font-mono text-[9px] font-bold uppercase tracking-[0.22em] text-flame-600">
              {BRAND.upper} · Control Room
            </p>
            <h1 className="text-lg font-bold uppercase tracking-wide text-ink leading-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-[11px] text-ink-mute mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>
        <div className="text-right font-mono text-[10px] text-ink-mute shrink-0">
          <p className="font-bold text-ink uppercase">Printed Report</p>
          <p>{generatedAt}</p>
          {typeof count === 'number' && (
            <p className="font-bold text-ink mt-0.5">{count} {count === 1 ? 'record' : 'records'}</p>
          )}
        </div>
      </div>

      {activeFilters.length > 0 && (
        <div className="mt-2.5 pt-2 border-t border-ink/20 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-ink-soft">
          {activeFilters.map((f, idx) => (
            <span key={idx}>
              <strong className="text-ink uppercase">{f.label}:</strong> {f.value}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

