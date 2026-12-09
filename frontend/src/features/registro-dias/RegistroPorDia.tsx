/**
 * <RegistroPorDia /> — linha do tempo da rua dia a dia: quem entrou (dia e hora
 * com segundos), as paradas com motivo, quem saiu e quem continua. Usado no
 * Centro de Operação, em Ruas Finalizadas e na Correção de processos.
 */
import React, { useMemo } from 'react';
import { CalendarDays, LogIn, LogOut, PauseCircle, PlayCircle } from 'lucide-react';
import { agruparPorDia, dataHoraSeg, diaLocal, formatarDia, horaSeg, SessaoDia } from './registroDias';

/** Hora; com a data na frente quando não é o dia de referência. */
const horaOuData = (ms: number, dia: string) => (diaLocal(ms) === dia ? horaSeg(ms) : dataHoraSeg(ms));

const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;

export const RegistroPorDia: React.FC<{
  sessoes: SessaoDia[];
  /** Relógio da tela (para quem ainda está trabalhando). */
  agoraMs?: number;
  titulo?: string;
  compacto?: boolean;
}> = ({ sessoes, agoraMs, titulo = 'Registro por dia — entradas, paradas e continuidade', compacto }) => {
  const agora = agoraMs ?? Date.now();
  // Recalcula a cada minuto (o relógio da tela muda a cada segundo).
  const minuto = Math.floor(agora / 60000);
  const dias = useMemo(() => agruparPorDia(sessoes, minuto * 60000), [sessoes, minuto]);

  if (dias.length === 0) return null;

  return (
    <section className={`rounded-2xl border border-sky-500/25 bg-slate-900/70 ${compacto ? 'p-3' : 'p-5'} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-300">
          <CalendarDays className="h-4 w-4" /> {titulo}
        </h4>
        {dias.length > 1 && (
          <span className="rounded-full border border-sky-400/40 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-black text-sky-200">
            Rua trabalhada em {dias.length} dias
          </span>
        )}
      </div>

      {dias.map((d, i) => (
        <div key={d.dia} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-black capitalize text-white">
              Dia {i + 1} — {formatarDia(d.dia)}
            </span>
            <span className="text-[11px] text-slate-400">
              {horaSeg(d.inicioMs)} até {d.fimMs ? horaSeg(d.fimMs) : <b className="text-emerald-300">agora (em andamento)</b>}
              {' '}• {d.pessoas.length} pessoa(s) • <b className="text-emerald-300">{hm(d.minutos)}</b> trabalhadas
            </span>
          </div>
          <ul className="space-y-1.5">
            {d.pessoas.map(p => (
              <li key={p.nome} className="rounded-lg bg-slate-900/70 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-white">{p.nome}</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-emerald-300"><LogIn className="h-3.5 w-3.5" /> entrou {horaSeg(p.entradaMs)}</span>
                    {p.situacao === 'SAIU' && p.saidaMs !== null && (
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <LogOut className="h-3.5 w-3.5" /> saiu {horaOuData(p.saidaMs, d.dia)}
                        {p.trechos[p.trechos.length - 1]?.motivo && <> ({p.trechos[p.trechos.length - 1].motivo})</>}
                      </span>
                    )}
                    {p.situacao === 'TRABALHANDO' && (
                      <span className="inline-flex items-center gap-1 font-black text-emerald-300"><PlayCircle className="h-3.5 w-3.5" /> trabalhando</span>
                    )}
                    {p.situacao === 'PAUSADO' && (
                      <span className="inline-flex items-center gap-1 font-black text-amber-300"><PauseCircle className="h-3.5 w-3.5" /> em pausa</span>
                    )}
                    <span className="font-mono text-emerald-200">{hm(p.minutos)}</span>
                  </span>
                </div>
                {p.retornoDe && (
                  <div className="mt-1 text-[11px] text-sky-300">
                    ↩ Continuação: parou em {dataHoraSeg(p.retornoDe.paradaMs)} ({p.retornoDe.motivo}) e voltou em {dataHoraSeg(p.entradaMs)}
                  </div>
                )}
                {p.paradas.length > 0 && (
                  <ul className="mt-1 space-y-0.5 pl-1 text-[11px] text-amber-200/90">
                    {p.paradas.map((pa, k) => (
                      <li key={k}>
                        ⏸ parou {horaOuData(pa.inicioMs, d.dia)} – {pa.fimMs ? <>voltou {horaOuData(pa.fimMs, d.dia)}</> : 'ainda parado'} • {pa.motivo}
                        {pa.fimMs && <span className="text-slate-400"> ({hm((pa.fimMs - pa.inicioMs) / 60000)})</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
};
