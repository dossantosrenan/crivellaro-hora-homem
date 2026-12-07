/**
 * <HorasEsquecidasAlerta /> — aviso automático de horas que ficaram abertas.
 *
 * Aparece sozinho quando alguém está com a hora rodando há mais de 12h.
 * O supervisor confere e corrige com um clique: a hora é encerrada no
 * horário do fim do turno (e não "agora"), evitando HH inflada.
 *
 * Não altera nada sem o clique do supervisor — assim quem está fazendo
 * hora extra de verdade não é cortado por engano.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlarmClockOff, CheckCircle2, Settings2 } from 'lucide-react';
import type { AlocacaoOperador } from '../../services/sessionAllocationEngine';
import { CONFIG_TURNO_PADRAO, ConfigTurno, detectarHorasEsquecidas, validarHorario } from './horasEsquecidasEngine';

const CONFIG_KEY = '@crivellaro:config_turno_v1';
const MOTIVO = 'Encerrado na revisão - hora esquecida (fim de turno)';

function carregarConfig(): ConfigTurno {
  try {
    const salvo = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null');
    if (salvo && validarHorario(salvo.fimTurno) && salvo.limiteHoras > 0) return salvo;
  } catch { /* usa o padrão */ }
  return CONFIG_TURNO_PADRAO;
}

const hora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const duracao = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;

interface Props {
  alocacoes: AlocacaoOperador[];
  /** Liga ao hook existente: stopOperatorSession + updateSessionManual. */
  onCorrigir: (alocacaoId: string, fimISO: string, motivo: string) => void;
}

export const HorasEsquecidasAlerta: React.FC<Props> = ({ alocacoes, onCorrigir }) => {
  const [config, setConfig] = useState<ConfigTurno>(carregarConfig);
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState(config.fimTurno);
  const [agora, setAgora] = useState(Date.now());
  const [corrigidas, setCorrigidas] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 60000);
    return () => window.clearInterval(t);
  }, []);

  const lista = useMemo(() => detectarHorasEsquecidas(alocacoes, agora, config), [alocacoes, agora, config]);

  const salvarConfig = () => {
    if (!validarHorario(rascunho)) return;
    const nova = { ...config, fimTurno: rascunho.trim() };
    setConfig(nova);
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify(nova)); } catch { /* sem armazenamento */ }
    setEditando(false);
  };

  const corrigir = (ids: string[]) => {
    for (const item of lista.filter(i => ids.includes(i.alocacaoId))) {
      onCorrigir(item.alocacaoId, item.fimSugerido, MOTIVO);
    }
    setCorrigidas(c => c + ids.length);
  };

  if (lista.length === 0) {
    return corrigidas > 0 ? (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-4 py-2 text-xs font-semibold text-emerald-200">
        <CheckCircle2 className="h-4 w-4" /> {corrigidas} hora(s) esquecida(s) corrigida(s) e sincronizada(s).
      </div>
    ) : null;
  }

  return (
    <div className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-4 text-amber-50">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlarmClockOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="text-sm font-black">
              {lista.length} hora(s) aberta(s) há mais de {config.limiteHoras}h — provável esquecimento
            </p>
            <p className="text-xs text-amber-200/80">
              Confira e corrija: a hora será encerrada no fim do turno ({config.fimTurno}) do dia em que começou.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditando(e => !e)}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 px-2.5 py-1.5 text-[11px] font-bold hover:bg-amber-500/20"
          >
            <Settings2 className="h-3.5 w-3.5" /> Fim do turno
          </button>
          <button
            type="button"
            onClick={() => corrigir(lista.map(i => i.alocacaoId))}
            className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-amber-400"
          >
            Corrigir todas
          </button>
        </div>
      </div>

      {editando && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span>Horário de fim do turno:</span>
          <input
            type="time"
            value={rascunho}
            onChange={e => setRascunho(e.target.value)}
            className="rounded-md border border-amber-400/40 bg-slate-950 px-2 py-1 text-white"
          />
          <button type="button" onClick={salvarConfig} className="rounded-md bg-amber-500 px-2.5 py-1 font-bold text-slate-950">
            Salvar
          </button>
        </div>
      )}

      <div className="mt-3 overflow-hidden rounded-xl border border-amber-400/20">
        <table className="w-full text-xs">
          <thead className="bg-amber-500/10 text-[10px] uppercase tracking-wide text-amber-200/80">
            <tr>
              <th className="px-3 py-2 text-left">Colaborador</th>
              <th className="px-3 py-2 text-left">Rua</th>
              <th className="px-3 py-2 text-left">Início</th>
              <th className="px-3 py-2 text-left">Aberta há</th>
              <th className="px-3 py-2 text-left">Fim sugerido</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {lista.map(i => (
              <tr key={i.alocacaoId} className="border-t border-amber-400/10">
                <td className="px-3 py-2 font-bold">{i.colaborador}</td>
                <td className="px-3 py-2">{i.rua}</td>
                <td className="px-3 py-2">{hora(i.inicio)}</td>
                <td className="px-3 py-2 font-mono text-amber-300">{duracao(i.abertaHaMin)}</td>
                <td className="px-3 py-2 font-mono text-emerald-300">{hora(i.fimSugerido)}</td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => corrigir([i.alocacaoId])}
                    className="rounded-md border border-amber-400/40 px-2 py-1 text-[11px] font-bold hover:bg-amber-500/20"
                  >
                    Corrigir
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
