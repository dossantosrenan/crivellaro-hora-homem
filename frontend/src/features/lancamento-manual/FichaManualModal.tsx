/**
 * <FichaManualModal /> — ficha somente-leitura de uma posição do Lançamento manual:
 * dados do processo, cada colaborador (entrada/saída com dia, paradas e motivo,
 * situação e horas) e as pendências que impedem o lançamento. Abre ao tocar no
 * cartão MANUAL; "Abrir lançamento" leva ao editor como antes.
 */
import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardEdit, PauseCircle, PlayCircle, X } from 'lucide-react';
import { DadosProcessoChips } from '../detalhe-processo/DadosProcessoChips';
import { RegistroPorDia } from '../registro-dias/RegistroPorDia';
import { diaBR, diaEntrada, montarLancamento, operacaoPausada, RascunhoManual, tempoExecucaoMin } from './lancamentoManualEngine';
import { AcaoInteligente, BarraInteligente } from '../botoes-inteligentes/BarraInteligente';

const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;

export const FichaManualModal: React.FC<{
  rascunho: RascunhoManual;
  onFechar: () => void;
  onAbrir: () => void;
  /** Master: barra com todos os botões inteligentes (abre o lançamento já na ação). */
  master?: boolean;
  onAcao?: (acao: AcaoInteligente) => void;
}> = ({ rascunho: r, onFechar, onAbrir, master, onAcao }) => {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);

  const agora = Date.now();
  const previa = montarLancamento(r, { agoraMs: agora, gerarId: () => Math.random().toString(36).slice(2) });
  const totais = new Map(previa.porColaborador.map(c => [c.id, c]));
  const peso = Number(r.pesoKg.replace(',', '.'));
  const execMin = tempoExecucaoMin(r, agora);

  return (
    <div className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6" onClick={onFechar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Dados do lançamento manual ${r.slot}`}
        className="w-full max-w-5xl space-y-4 rounded-2xl border border-amber-400/50 bg-slate-950 p-4 text-white shadow-2xl sm:p-6"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-xl font-black">
              <ClipboardEdit className="h-6 w-6 text-amber-400" /> Dados do processo — MANUAL {r.slot}
            </h3>
            <p className="mt-0.5 text-sm text-slate-300">
              {master ? 'Botões inteligentes liberados para o Master.' : 'Somente leitura.'} Salvo às {new Date(r.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              {execMin > 0 && <> · tempo de execução <b className="text-white">{hm(execMin)}</b></>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onAbrir}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-black text-slate-950 hover:bg-amber-400">
              <ClipboardEdit className="h-4 w-4" /> Abrir lançamento
            </button>
            <button type="button" onClick={onFechar}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-black hover:bg-slate-700">
              <X className="h-4 w-4" /> Fechar
            </button>
          </div>
        </div>

        {master && onAcao && (
          <BarraInteligente
            execucaoMin={execMin}
            pausada={operacaoPausada(r)}
            onAcao={acao => (acao === 'fechar' ? onFechar() : onAcao(acao))}
            className="rounded-xl border border-amber-400/30 bg-slate-900/70 p-2.5"
          />
        )}

        <DadosProcessoChips
          dados={{
            numero: r.numeroProcesso,
            cacamba: r.cacamba,
            cliente: r.cliente,
            galpao: r.galpao,
            rua: r.rua,
            material: r.material,
            molhado: r.condicao === 'MOLHADO' ? true : r.condicao === 'SECO' ? false : null,
            pesoKg: peso > 0 ? peso : null,
            inicio: r.data ? diaBR(r.data) : '',
          }}
        />

        {previa.erros.length > 0 ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3">
            <div className="flex items-center gap-1.5 text-sm font-black text-rose-200">
              <AlertTriangle className="h-4 w-4" /> Pendências / possíveis erros ({previa.erros.length})
            </div>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-rose-100">
              {previa.erros.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          </div>
        ) : (
          <p className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm font-bold text-emerald-200">
            <CheckCircle2 className="h-4 w-4" /> Tudo preenchido — pronto para lançar. Total {hm(previa.totalMinutos)} de HH.
          </p>
        )}

        <div>
          <h4 className="mb-2 text-sm font-black uppercase text-sky-300">Equipe ({r.colaboradores.length})</h4>
          {r.colaboradores.length === 0 ? <p className="text-sm text-slate-400">Nenhum colaborador lançado.</p> : (
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              {r.colaboradores.map((c, i) => {
                const t = totais.get(c.id);
                const pausado = !c.fim.trim() && c.paradas.some(p => p.inicio && !p.fim.trim());
                const trabalhando = !c.fim.trim() && !pausado;
                return (
                  <div key={c.id} className={`rounded-xl border-2 bg-slate-900/70 p-3 ${trabalhando ? 'border-emerald-400/60' : pausado ? 'border-amber-400/60' : 'border-slate-700'}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-base font-black">{c.nome.trim() || `Colaborador ${i + 1}`}</div>
                        <div className="text-xs text-slate-400">{c.funcao || '—'}</div>
                      </div>
                      {trabalhando && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-300 px-2.5 py-0.5 text-[11px] font-black text-slate-950"><PlayCircle className="h-3 w-3" /> TRABALHANDO</span>}
                      {pausado && <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-black text-slate-950"><PauseCircle className="h-3 w-3" /> PARADO</span>}
                      {!trabalhando && !pausado && <span className="rounded-full bg-slate-700 px-2.5 py-0.5 text-[11px] font-black">SAIU</span>}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                      <Mini rotulo="Entrada" valor={`${diaBR(diaEntrada(r, c))} ${c.inicio || '—'}`} />
                      <Mini rotulo="Saída" valor={c.fim.trim() ? `${c.dataFim ? `${diaBR(c.dataFim)} ` : ''}${c.fim}` : 'em aberto'} />
                      <Mini rotulo="Trabalhado" valor={t ? hm(t.minutos) : '—'} forte />
                      <Mini rotulo="Parado" valor={t ? hm(t.minutosParado) : '—'} />
                    </div>
                    {c.paradas.length > 0 && (
                      <ul className="mt-2 space-y-0.5 text-xs text-slate-300">
                        {c.paradas.map(p => (
                          <li key={p.id}>
                            ⏸ {p.data ? `${diaBR(p.data)} ` : ''}{p.inicio || '—'} – {p.fim ? `${p.dataFim ? `${diaBR(p.dataFim)} ` : ''}${p.fim}` : 'em aberto'} · <b>{p.motivo || 'sem motivo'}</b>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {previa.sessoes.length > 0 && <RegistroPorDia sessoes={previa.sessoes} agoraMs={agora} compacto />}

        <p className="text-xs text-slate-400">{(r.fotos ?? []).length} foto(s) anexada(s).</p>
      </div>
    </div>
  );
};

const Mini: React.FC<{ rotulo: string; valor: string; forte?: boolean }> = ({ rotulo, valor, forte }) => (
  <div className="rounded-lg bg-slate-950/70 p-1.5">
    <div className="text-[10px] uppercase text-slate-400">{rotulo}</div>
    <div className={`font-mono tabular-nums ${forte ? 'text-sm font-black text-emerald-300' : 'font-bold'}`}>{valor}</div>
  </div>
);
