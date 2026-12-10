/**
 * <CartoesStartParada /> — os dois cartões grandes "Start" e "Parada" da aba Ruas, repetidos
 * no Manual, no Monte e na Umidade (pedido do Renan, dez/2026: "igual para todos os processos").
 *
 *  - Start: marca as posições (Manual) ou escolhe quantas equipes (Monte/Umidade) e começa agora.
 *  - Parada: marca o que está trabalhando e escolhe o motivo — os mesmos 3 da rua
 *    (almoço, fim de expediente, parada técnica).
 */
import React, { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { MOTIVOS_PARADA_LOTE } from '../monte-umidade/monteUmidadeEngine';

const HOVER = 'transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none';

export interface ItemLote {
  id: string;
  rotulo: string;
  sub?: string;
  /** Pode receber Start (está livre). */
  podeStart: boolean;
  /** Pode parar (está trabalhando e não está parado). */
  podeParar: boolean;
}

interface Props {
  /** "posições" (Manual) ou "equipes" (Monte/Umidade). */
  plural: string;
  itens: ItemLote[];
  /** Monte/Umidade: o Start escolhe QUANTAS equipes começam (não há posições fixas). */
  startPorQuantidade?: boolean;
  onStart: (ids: string[], quantidade: number) => Promise<void> | void;
  onParar: (ids: string[], motivo: string) => Promise<void> | void;
}

export const CartoesStartParada: React.FC<Props> = ({ plural, itens, startPorQuantidade, onStart, onParar }) => {
  const [modo, setModo] = useState<null | 'start' | 'parada'>(null);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [quantidade, setQuantidade] = useState(1);
  const [motivo, setMotivo] = useState<string>(MOTIVOS_PARADA_LOTE[0].motivo);
  const [enviando, setEnviando] = useState(false);

  const abrir = (m: 'start' | 'parada') => { setModo(modo === m ? null : m); setMarcados([]); setQuantidade(1); setMotivo(MOTIVOS_PARADA_LOTE[0].motivo); };
  const fechar = () => { setModo(null); setMarcados([]); };
  const alternar = (id: string) => setMarcados(l => (l.includes(id) ? l.filter(x => x !== id) : [...l, id]));

  const confirmar = async () => {
    setEnviando(true);
    try {
      if (modo === 'start') await onStart(marcados, startPorQuantidade ? quantidade : marcados.length);
      else if (modo === 'parada') await onParar(marcados, motivo);
      fechar();
    } finally {
      setEnviando(false);
    }
  };

  const marcaveis = itens.filter(i => (modo === 'start' ? i.podeStart : i.podeParar));
  const qtdConfirmar = modo === 'start' && startPorQuantidade ? quantidade : marcados.length;
  const rotuloMotivo = MOTIVOS_PARADA_LOTE.find(t => t.motivo === motivo)?.rotulo ?? motivo;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button type="button" onClick={() => abrir('start')}
          className={`group flex items-center gap-4 rounded-2xl border-2 px-5 py-4 text-left shadow-lg transition-all duration-150 hover:-translate-y-0.5 hover:border-sky-300 hover:bg-sky-500/25 hover:shadow-sky-500/30 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
            modo === 'start' ? 'border-sky-300 bg-sky-500/25' : 'border-sky-400/60 bg-sky-500/10'}`}>
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sky-400 text-slate-950 transition-transform duration-150 group-hover:scale-110">
            <Play className="h-6 w-6" />
          </span>
          <span>
            <span className="block text-lg font-black text-white">Start em várias {plural}</span>
            <span className="block text-sm font-semibold text-sky-200 group-hover:text-sky-100">
              {startPorQuantidade ? 'Escolha quantas equipes vão começar agora' : `Marque as ${plural} que vão começar agora`}
            </span>
          </span>
        </button>
        <button type="button" onClick={() => abrir('parada')}
          className={`group flex items-center gap-4 rounded-2xl border-2 px-5 py-4 text-left shadow-lg transition-all duration-150 hover:-translate-y-0.5 hover:border-amber-300 hover:bg-amber-500/25 hover:shadow-amber-500/30 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
            modo === 'parada' ? 'border-amber-300 bg-amber-500/25' : 'border-amber-400/60 bg-amber-500/10'}`}>
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-400 text-slate-950 transition-transform duration-150 group-hover:scale-110">
            <Pause className="h-6 w-6" />
          </span>
          <span>
            <span className="block text-lg font-black text-white">Parada em várias {plural}</span>
            <span className="block text-sm font-semibold text-amber-200 group-hover:text-amber-100">Almoço, fim de expediente ou parada técnica</span>
          </span>
        </button>
      </div>

      {modo && (
        <div className={`space-y-3 rounded-xl border p-3 text-sm ${modo === 'parada' ? 'border-amber-400/50 bg-amber-950/40 text-amber-100' : 'border-sky-400/50 bg-sky-950/40 text-sky-100'}`}>
          {modo === 'parada' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">Motivo da parada:</span>
              {MOTIVOS_PARADA_LOTE.map(t => (
                <button key={t.motivo} type="button" onClick={() => setMotivo(t.motivo)}
                  className={`${HOVER} rounded-xl border px-4 py-2.5 font-black ${motivo === t.motivo
                    ? 'border-amber-300 bg-amber-400 text-slate-950' : 'border-amber-400/40 text-amber-100 hover:bg-amber-500/20'}`}>
                  {t.rotulo}
                </button>
              ))}
            </div>
          )}

          {modo === 'start' && startPorQuantidade ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">Quantas equipes começam agora?</span>
              {[1, 2, 3, 4, 5, 6].map(n => (
                <button key={n} type="button" onClick={() => setQuantidade(n)}
                  className={`${HOVER} h-11 w-11 rounded-xl border text-base font-black ${quantidade === n
                    ? 'border-sky-300 bg-sky-400 text-slate-950' : 'border-sky-400/40 text-sky-100 hover:bg-sky-500/20'}`}>
                  {n}
                </button>
              ))}
              <span className="text-xs text-sky-200">A equipe e as caçambas você lança depois, no Centro de Operação de cada uma.</span>
            </div>
          ) : (
            <>
              <p className="font-bold">
                {modo === 'start' ? `Marque as ${plural} livres que vão começar agora:` : `Marque as ${plural} que vão parar:`}
              </p>
              {marcaveis.length === 0 ? (
                <p className="text-xs opacity-80">{modo === 'start' ? `Nenhuma das ${plural} está livre.` : `Nenhuma das ${plural} está trabalhando agora.`}</p>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {marcaveis.map(i => {
                    const marcado = marcados.includes(i.id);
                    return (
                      <button key={i.id} type="button" onClick={() => alternar(i.id)}
                        className={`${HOVER} rounded-2xl border-2 px-3 py-3 text-left ${marcado
                          ? (modo === 'parada' ? 'border-amber-300 bg-amber-900/60 ring-2 ring-amber-300/50' : 'border-sky-300 bg-sky-900/60 ring-2 ring-sky-300/50')
                          : 'border-slate-700 bg-slate-900/80 hover:border-slate-400'}`}>
                        <span className="block text-base font-black text-white">{i.rotulo}</span>
                        <span className="block text-xs text-slate-300">{marcado ? '✓ Marcada' : i.sub}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!(modo === 'start' && startPorQuantidade) && (
              <>
                <button type="button" onClick={() => setMarcados([])}
                  className={`${HOVER} rounded-lg border border-slate-600 px-4 py-2.5 font-bold text-slate-200 hover:bg-slate-800`}>
                  Desmarcar
                </button>
                <span className="ml-auto font-black">{marcados.length} marcada(s)</span>
              </>
            )}
            <button type="button" disabled={qtdConfirmar === 0 || enviando} onClick={() => void confirmar()}
              className={`${HOVER} ${startPorQuantidade && modo === 'start' ? 'ml-auto' : ''} inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-40 ${
                modo === 'parada' ? 'bg-amber-400 hover:bg-amber-300' : 'bg-sky-500 hover:bg-sky-400'}`}>
              {modo === 'parada' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {enviando ? 'Enviando...' : modo === 'parada' ? `Parar (${qtdConfirmar}) — ${rotuloMotivo}` : `Dar Start (${qtdConfirmar})`}
            </button>
            <button type="button" onClick={fechar}
              className={`${HOVER} rounded-lg border border-slate-600 px-4 py-2.5 font-bold text-slate-200 hover:bg-slate-800`}>
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
