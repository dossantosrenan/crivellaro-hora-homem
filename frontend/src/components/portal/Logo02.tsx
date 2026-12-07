import React, { useState } from 'react';

interface Logo02Props {
  compact?: boolean;
  className?: string;
}

export const Logo02: React.FC<Logo02Props> = ({ compact = false, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    return (
      <div className={`flex items-center gap-3 ${className}`}>
        <img
          src="/logo02.png"
          alt="Crivellaro Ambiental"
          onError={() => setImgFailed(true)}
          className={compact ? 'h-9 w-auto rounded-md object-contain' : 'h-14 w-auto rounded-lg object-contain'}
        />
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 shadow-inner">
        <svg viewBox="0 0 40 40" className="h-7 w-7" aria-hidden="true">
          <circle cx="20" cy="20" r="18" fill="#064E3B" stroke="#10B981" strokeWidth="2" />
          <text
            x="20"
            y="24"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="13"
            fontWeight="800"
            fontFamily="system-ui, sans-serif"
          >
            CA
          </text>
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="text-sm font-extrabold tracking-wider text-white">
            CRIVELLARO
          </div>
          <div className="text-[10px] font-semibold tracking-[0.22em] text-emerald-300">
            AMBIENTAL
          </div>
        </div>
      )}
    </div>
  );
};
