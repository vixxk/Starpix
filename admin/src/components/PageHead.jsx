import React from 'react';

export default function PageHead({ title, subtitle, actions, icon, hideOnMobile = true }) {
  return (
    <>
      <div className={`${hideOnMobile ? 'hidden sm:flex' : 'flex'} flex-col sm:flex-row sm:items-center justify-between gap-[3vw] sm:gap-4 mb-[4vw] sm:mb-6`}>
        <div className="flex items-center gap-[2.8vw] sm:gap-3.5 min-w-0">
          {icon && (
            <div className="icon-chip w-[10vw] h-[10vw] max-w-11 max-h-11 min-w-9 min-h-9 sm:w-11 sm:h-11 text-[4.5vw] sm:text-lg bg-ink text-flame-400 shadow-hard-sm shrink-0">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="display-hero text-[clamp(16px,5vw,20px)] sm:text-xl text-ink tracking-tight">{title}</h3>
            {subtitle && <p className="text-[clamp(10px,3vw,12px)] sm:text-xs text-ink-mute font-medium mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-[2.5vw] sm:gap-2.5 min-w-0 w-full sm:w-auto">{actions}</div>
        )}
      </div>
      {hideOnMobile && actions && (
        <div className="sm:hidden mb-[3.5vw] flex flex-wrap gap-[2.5vw]">{actions}</div>
      )}
    </>
  );
}