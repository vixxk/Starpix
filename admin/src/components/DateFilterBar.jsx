import React from 'react';
import { CalendarBlank, CalendarDots, X } from '@phosphor-icons/react';
import { DEFAULT_DATE_FILTER, hasActiveDateFilter, toLocalIsoDate } from '../utils/dateFilter';

/**
 * Shared warm-brutalist date filter control supporting:
 * - All Dates
 * - Specific Custom Date (`mode: 'single'`)
 * - Custom Date Range (`mode: 'range'`)
 * - Quick Presets (Today, Yesterday, 7D, Month)
 */
export default function DateFilterBar({
  value = DEFAULT_DATE_FILTER,
  onChange,
  label = 'Date Filter',
  compact = false,
  className = '',
  showPresets = true,
}) {
  const active = hasActiveDateFilter(value);

  const setMode = (mode) => {
    if (mode === 'all') {
      onChange({ ...DEFAULT_DATE_FILTER });
    } else if (mode === 'single') {
      onChange({
        mode: 'single',
        date: value.date || value.from || toLocalIsoDate(new Date()),
        from: '',
        to: '',
      });
    } else {
      const today = toLocalIsoDate(new Date());
      onChange({
        mode: 'range',
        date: '',
        from: value.from || value.date || '',
        to: value.to || today,
      });
    }
  };

  const applyPreset = (preset) => {
    const now = new Date();
    if (preset === 'today') {
      const today = toLocalIsoDate(now);
      onChange({ mode: 'single', date: today, from: '', to: '' });
    } else if (preset === 'yesterday') {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      onChange({ mode: 'single', date: toLocalIsoDate(y), from: '', to: '' });
    } else if (preset === '7d') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      onChange({ mode: 'range', date: '', from: toLocalIsoDate(start), to: toLocalIsoDate(now) });
    } else if (preset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      onChange({ mode: 'range', date: '', from: toLocalIsoDate(start), to: toLocalIsoDate(now) });
    }
  };

  const todayIso = toLocalIsoDate(new Date());
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yestIso = toLocalIsoDate(yestDate);
  const weekDate = new Date();
  weekDate.setDate(weekDate.getDate() - 6);
  const weekIso = toLocalIsoDate(weekDate);
  const monthDate = new Date();
  const monthStartIso = toLocalIsoDate(new Date(monthDate.getFullYear(), monthDate.getMonth(), 1));

  const isToday = value.mode === 'single' && value.date === todayIso;
  const isYesterday = value.mode === 'single' && value.date === yestIso;
  const is7d = value.mode === 'range' && value.from === weekIso && value.to === todayIso;
  const isMonth = value.mode === 'range' && value.from === monthStartIso && value.to === todayIso;

  return (
    <div
      className={`flex flex-wrap items-center gap-[2vw] sm:gap-2 ${
        compact ? '' : 'pt-[3vw] mt-[3vw] sm:pt-2.5 sm:mt-2.5 border-t border-ink/15'
      } ${className}`}
    >
      {/* Label */}
      <span className="inline-flex items-center gap-1.5 font-mono text-[clamp(9px,2.6vw,10px)] sm:text-[10px] font-bold uppercase tracking-[0.14em] text-ink-mute shrink-0">
        {value.mode === 'range' ? (
          <CalendarDots className="w-3.5 h-3.5 text-flame-600" weight="bold" />
        ) : (
          <CalendarBlank className="w-3.5 h-3.5 text-flame-600" weight="bold" />
        )}
        {label}:
      </span>

      {/* Mode Switcher */}
      <div className="inline-flex border-2 border-ink rounded-[2px] overflow-hidden shrink-0 bg-paper-50">
        {[
          { key: 'all', text: 'All' },
          { key: 'single', text: 'Date' },
          { key: 'range', text: 'Range' },
        ].map((opt, idx) => {
          const isActive = value.mode === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setMode(opt.key)}
              className={`px-[3vw] py-[1.8vw] sm:px-2.5 sm:py-1 text-[clamp(9px,2.8vw,10px)] sm:text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                idx > 0 ? 'border-l-2 border-ink' : ''
              } ${
                isActive
                  ? 'bg-ink text-paper-50'
                  : 'bg-white text-ink-mute hover:bg-paper-100 hover:text-ink'
              }`}
            >
              {opt.text}
            </button>
          );
        })}
      </div>

      {/* Inputs based on mode */}
      {value.mode === 'single' && (
        <div className="flex items-center gap-1.5 max-lg:flex-1 max-lg:min-w-0">
          <input
            type="date"
            aria-label="Filter by specific date"
            value={value.date || ''}
            onChange={(e) =>
              onChange({ mode: 'single', date: e.target.value, from: '', to: '' })
            }
            className="bg-white border-2 border-ink rounded-[2px] px-2.5 py-1 text-xs max-lg:text-base max-lg:h-[11vw] max-lg:max-h-11 max-lg:min-h-9 max-lg:flex-1 max-lg:min-w-0 font-semibold text-ink focus:outline-none focus:border-flame-500 h-8"
          />
        </div>
      )}

      {value.mode === 'range' && (
        <div className="flex flex-wrap items-center gap-1.5 max-lg:w-full">
          <input
            type="date"
            aria-label="Start date"
            value={value.from || ''}
            max={value.to || undefined}
            onChange={(e) =>
              onChange({ mode: 'range', date: '', from: e.target.value, to: value.to || '' })
            }
            className="bg-white border-2 border-ink rounded-[2px] px-2.5 py-1 text-xs max-lg:text-base max-lg:h-[11vw] max-lg:max-h-11 max-lg:min-h-9 max-lg:flex-1 max-lg:min-w-0 font-semibold text-ink focus:outline-none focus:border-flame-500 h-8"
          />
          <span className="font-mono text-[10px] font-bold text-ink-mute uppercase">to</span>
          <input
            type="date"
            aria-label="End date"
            value={value.to || ''}
            min={value.from || undefined}
            onChange={(e) =>
              onChange({ mode: 'range', date: '', from: value.from || '', to: e.target.value })
            }
            className="bg-white border-2 border-ink rounded-[2px] px-2.5 py-1 text-xs max-lg:text-base max-lg:h-[11vw] max-lg:max-h-11 max-lg:min-h-9 max-lg:flex-1 max-lg:min-w-0 font-semibold text-ink focus:outline-none focus:border-flame-500 h-8"
          />
        </div>
      )}

      {/* Quick Presets */}
      {showPresets && (
        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'today', text: 'Today', on: isToday },
            { id: 'yesterday', text: 'Yesterday', on: isYesterday },
            { id: '7d', text: 'Last 7D', on: is7d },
            { id: 'month', text: 'This Month', on: isMonth },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`border-2 rounded-[2px] px-[2.8vw] py-[1.8vw] sm:px-2 sm:py-1 text-[clamp(9px,2.8vw,10px)] sm:text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                p.on
                  ? 'bg-flame-500 border-ink text-ink shadow-[2px_2px_0_#17120C]'
                  : 'bg-paper-50 border-ink/30 text-ink-mute hover:bg-paper-100 hover:text-ink hover:border-ink'
              }`}
            >
              {p.text}
            </button>
          ))}
        </div>
      )}

      {/* Clear button */}
      {active && (
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_DATE_FILTER })}
          title="Clear date filter"
          className="inline-flex items-center gap-1 border-2 border-red-600/70 bg-red-50 hover:bg-red-600 text-red-700 hover:text-white rounded-[2px] px-[2.8vw] py-[1.8vw] sm:px-2 sm:py-1 text-[clamp(9px,2.8vw,10px)] sm:text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ml-auto sm:ml-0"
        >
          <X className="w-3 h-3" weight="bold" />
          Clear
        </button>
      )}
    </div>
  );
}

