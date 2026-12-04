import React, { useState, useEffect } from 'react';
import { X, Play, Pause, Clock, MapPin, Package } from 'lucide-react';
import {
  ProcessoCacamba,
  AlocacaoOperador,
  calcSessionNetMinutes,
  formatMinutesToHHMM,
} from '../../services/sessionAllocationEngine';
import { PauseReasonModal } from './PauseReasonModal';

interface RuaOverviewDrawerProps {
  isOpen: boolean;
  rua: string;
  processo: ProcessoCacamba | null;
  alocacoes: AlocacaoOperador[];
  onClose: () => void;
  onPauseOperator: (alocacaoId: string, motivo: string) => void;
  onResumeOperator: (operadorNome: string) => void;
}

export const RuaOverviewDrawer: React.FC<RuaOverviewDrawerProps> = ({
  isOpen,
  rua,
  processo,
  alocacoes,
  onClose,
  onPauseOperator,
  onResumeOperator,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());
  const [pauseTarget, setPauseTarget] = useState<{ id: string; nome: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const nowIso = new Date(nowMs).toISOString();
  const emExecucao = alocacoes.filter(a => a.status === 'ATIVO');
  const emPausa = alocacoes.filter(a => a.status === 'PAUSADO');

  const elapsedProcMin = processo
    ? Math.max(0, Math.round((nowMs - new Date(processo.criado_em).getTime()) / 60000))
    : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-xl bg-slate-950 border-l border-emerald-500/30 h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-6 py-4 bg-emerald-950/50 border-b border-emerald-500/20 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-emerald-400" />
              <h3 className="text-base font-black text-white">
                Visão Geral da Rua {rua}
              </h3>
            </div>
            {processo ? (
              <p className="text-xs text-emerald-300 mt-1">
                Processo #{processo.numero_processo} • {processo.cliente_id} • Caçamba{' '}
                {processo.cacamba}
              </p>
            ) : (
              <p className="text-xs text-slate-400 mt-1">Nenhum processo ativo nesta rua</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Process Summary Strip */}
        {processo && (
          <div className="px-6 py-3 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-200 font-bold">
              <Package className="w-4 h-4 text-emerald-400" />
              <span>
                {processo.material} • {processo.peso_kg.toLocaleString('pt-BR')} kg
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-emerald-300 font-bold">
              <Clock className="w-4 h-4" />
              <span>Tempo decorrido: {formatMinutesToHHMM(elapsedProcMin)}</span>
            </div>
          </div>
        )}

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Bloco 1: Em Execução */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                🟢 Em Execução ({emExecucao.length})
              </h4>
            </div>

            {emExecucao.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-900/50 border border-slate-800 rounded-xl p-3">
                Nenhum colaborador trabalhando ativamente nesta rua no momento.
              </p>
            ) : (
              <div className="space-y-2">
                {emExecucao.map(a => {
                  const netMin = calcSessionNetMinutes(a, nowIso);
                  return (
                    <div
                      key={a.id}
                      className="p-3.5 rounded-xl bg-emerald-950/25 border border-emerald-500/30 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-black text-white">{a.operador_nome}</p>
                        <p className="text-xs text-emerald-300 font-semibold mt-0.5">
                          Cronômetro: {formatMinutesToHHMM(netMin)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPauseTarget({ id: a.id, nome: a.operador_nome })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 hover:bg-amber-500/30 text-xs font-bold"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pausar</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloco 2: Em Pausa / Parados */}
          <div className="space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
              🟡 Em Pausa / Parados ({emPausa.length})
            </h4>

            {emPausa.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-900/50 border border-slate-800 rounded-xl p-3">
                Nenhum colaborador em pausa nesta rua.
              </p>
            ) : (
              <div className="space-y-2">
                {emPausa.map(a => {
                  const idleMin = a.data_hora_fim
                    ? Math.max(0, Math.round((nowMs - new Date(a.data_hora_fim).getTime()) / 60000))
                    : 0;
                  return (
                    <div
                      key={a.id}
                      className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-black text-white">{a.operador_nome}</p>
                        <p className="text-xs text-amber-300 font-semibold mt-0.5">
                          Motivo: {a.motivo_parada || 'Pausa operacional'}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Tempo ocioso acumulado: {formatMinutesToHHMM(idleMin)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onResumeOperator(a.operador_nome)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Retomar Trabalho</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <PauseReasonModal
        isOpen={Boolean(pauseTarget)}
        operadorNome={pauseTarget?.nome ?? ''}
        onSelectReason={(motivo) => {
          if (pauseTarget) {
            onPauseOperator(pauseTarget.id, motivo);
            setPauseTarget(null);
          }
        }}
        onClose={() => setPauseTarget(null)}
      />
    </div>
  );
};
