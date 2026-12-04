import React from 'react';
import { X, PauseCircle } from 'lucide-react';
import { MOTIVOS_PARADA_CATALOGO } from './motivosParadaCatalog';

interface PauseReasonModalProps {
  isOpen: boolean;
  operadorNome: string;
  onSelectReason: (motivo: string) => void;
  onClose: () => void;
}

export const PauseReasonModal: React.FC<PauseReasonModalProps> = ({
  isOpen,
  operadorNome,
  onSelectReason,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-950 border border-amber-500/35 rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-hidden flex flex-col shadow-2xl">
        <div className="px-5 py-4 bg-amber-950/40 border-b border-amber-500/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PauseCircle className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-sm font-black text-white">Selecionar Motivo da Parada</h3>
              <p className="text-xs text-amber-300">Colaborador: {operadorNome}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {MOTIVOS_PARADA_CATALOGO.map(cat => (
            <div key={cat.categoria} className="space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">
                {cat.categoria}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {cat.motivos.map(motivo => (
                  <button
                    key={motivo}
                    type="button"
                    onClick={() => onSelectReason(motivo)}
                    className="text-left px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-400/60 hover:bg-amber-500/10 text-xs font-semibold text-slate-200 hover:text-white transition-all"
                  >
                    {motivo}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
