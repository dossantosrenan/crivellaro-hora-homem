/**
 * <EquipeDoProcesso /> — quem trabalhou no processo: cada entrada/saída com
 * início, fim, almoço e horas; subtotal por pessoa e TOTAL do processo no final.
 * Usado em Ruas Finalizadas e na Correção de processos do Master.
 */
import React, { useMemo } from 'react';
import { Clock, Users } from 'lucide-react';
import { formatarHM, resumirEquipe, SessaoEquipe } from './equipeProcesso';
import { RegistroPorDia } from '../registro-dias/RegistroPorDia';

// Dia completo e hora com segundos (uma rua pode levar mais de um dia).
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

export const EquipeDoProcesso: React.FC<{
  sessoes: SessaoEquipe[];
  /** Para processo finalizado: horas abertas contam até o fim do processo. */
  fimDoProcesso?: string | null;
  /** Opcional: produção atribuída por pessoa (chave = nome em minúsculas). */
  producaoKg?: Record<string, number>;
}> = ({ sessoes, fimDoProcesso, producaoKg }) => {
  const r = useMemo(
    () => resumirEquipe(sessoes, fimDoProcesso ? new Date(fimDoProcesso).getTime() : Date.now()),
    [sessoes, fimDoProcesso]
  );

  if (r.pessoas.length === 0) {
    return <p className="text-xs text-slate-500">Nenhum colaborador apontado neste processo.</p>;
  }

  const porDia = sessoes.map(x => ({
    operador_nome: x.colaborador, data_hora_inicio: x.inicio, data_hora_fim: x.fim, status: x.status,
    motivo_parada: x.motivo ?? null, desconto_almoco_min: x.almocoMin,
  }));

  return (
    <div className="space-y-2">
      <RegistroPorDia sessoes={porDia} agoraMs={fimDoProcesso ? new Date(fimDoProcesso).getTime() : undefined} compacto />
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5 text-sky-300" /> <b>{r.pessoas.length}</b> colaborador(es)</span>
        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-emerald-300" /> <b>{r.totalEntradas}</b> entrada(s)/saída(s)</span>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="w-full min-w-[720px] text-xs">
          <thead className="bg-slate-950 text-[10px] uppercase tracking-wide text-slate-400">
            <tr>
              <th className="px-3 py-2 text-left">Colaborador</th>
              <th className="px-3 py-2 text-left">Função</th>
              <th className="px-3 py-2 text-left">Hora de início</th>
              <th className="px-3 py-2 text-left">Hora de fim</th>
              <th className="px-3 py-2 text-right">Almoço</th>
              <th className="px-3 py-2 text-right">Horas</th>
              {producaoKg && <th className="px-3 py-2 text-right">Produção (kg)</th>}
            </tr>
          </thead>
          <tbody>
            {r.pessoas.map(p => (
              <React.Fragment key={p.chave}>
                {p.sessoes.map((s, i) => (
                  <tr key={s.id} className={i === 0 ? 'border-t border-slate-800' : ''}>
                    <td className="px-3 py-1.5 font-bold text-white">{i === 0 ? p.nome : ''}</td>
                    <td className="px-3 py-1.5 text-slate-300">{i === 0 ? p.funcao : ''}</td>
                    <td className="px-3 py-1.5 font-mono">{dataHora(s.inicio)}</td>
                    <td className="px-3 py-1.5 font-mono">
                      {s.fim ? dataHora(s.fim) : <span className="text-emerald-300">trabalhando</span>}
                      {s.motivo && s.status === 'PAUSADO' && <span className="ml-1 text-[10px] text-amber-300">(pausa: {s.motivo})</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right text-slate-400">{s.almocoMin ? `${s.almocoMin} min` : '—'}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{formatarHM(s.minutos)}</td>
                    {producaoKg && <td className="px-3 py-1.5" />}
                  </tr>
                ))}
                {p.sessoes.length > 1 || producaoKg ? (
                  <tr className="bg-slate-900/60">
                    <td colSpan={5} className="px-3 py-1.5 text-right text-[11px] font-bold text-slate-300">
                      Subtotal {p.nome}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-emerald-300">{formatarHM(p.minutos)}</td>
                    {producaoKg && (
                      <td className="px-3 py-1.5 text-right font-bold">
                        {(producaoKg[p.chave] ?? 0).toLocaleString('pt-BR')}
                      </td>
                    )}
                  </tr>
                ) : null}
              </React.Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-emerald-500/40 bg-emerald-500/10">
              <td colSpan={5} className="px-3 py-2 text-right text-xs font-black uppercase tracking-wide text-emerald-200">
                Total de horas do processo
              </td>
              <td className="px-3 py-2 text-right font-mono text-sm font-black text-emerald-300">{formatarHM(r.totalMinutos)}</td>
              {producaoKg && (
                <td className="px-3 py-2 text-right text-sm font-black">
                  {Object.values(producaoKg).reduce((s, v) => s + v, 0).toLocaleString('pt-BR')}
                </td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
