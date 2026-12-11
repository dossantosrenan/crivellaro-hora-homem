/**
 * inicioPeloStart.ts — de quando contam as horas de quem entra numa rua que teve "Start".
 *
 * Pedido do Renan (dez/2026): o apontador dá Start em várias ruas de uma vez e depois
 * cadastra os colaboradores um por um, sem pressa. A 1ª entrada de cada colaborador no
 * processo conta a partir do horário do start, não da hora do cadastro.
 *
 * Volta para "agora" quando:
 *  - a rua não teve start;
 *  - a pessoa já teve entrada neste processo (é retomada/reentrada);
 *  - a pessoa está ativa em outra rua (seria transferida agora; contar desde o start
 *    pagaria a mesma hora duas vezes);
 *  - a pessoa trabalhou em outra rua depois do start (mesmo motivo);
 *  - o start ficou no futuro (relógio errado);
 *  - o start é de OUTRO DIA (ficou pendurado de ontem): não pode puxar a noite para a hora de ninguém.
 */
import type { AlocacaoOperador } from '../../services/sessionAllocationEngine';
import { chaveColaborador } from '../colaboradores/identidadeColaborador.ts';

export interface RuaStart {
  id: string;
  rua: string;
  galpao: string | null;
  iniciado_em: string;
  status: 'ABERTO' | 'USADO' | 'CANCELADO';
  processo_id: string | null;
  iniciado_por: string;
}

const diaLocal = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** O start só vale no mesmo dia em que foi dado (e nunca no futuro). */
export function startValeAgora(startIso: string | null | undefined, agoraIso: string): boolean {
  if (!startIso) return false;
  const startMs = new Date(startIso).getTime();
  const agoraMs = new Date(agoraIso).getTime();
  return Number.isFinite(startMs) && startMs <= agoraMs && diaLocal(startMs) === diaLocal(agoraMs);
}

export function inicioDaEntrada(
  processoId: string,
  operadorNome: string,
  alocacoes: AlocacaoOperador[],
  startIso: string | null | undefined,
  agoraIso: string,
): { inicio: string; peloStart: boolean } {
  const agora = { inicio: agoraIso, peloStart: false };
  if (!startValeAgora(startIso, agoraIso)) return agora;
  const startMs = new Date(startIso!).getTime();
  const k = chaveColaborador(operadorNome);
  for (const a of alocacoes) {
    if (chaveColaborador(a.operador_nome) !== k) continue;
    if (a.processo_id === processoId) return agora;
    if (a.status === 'ATIVO') return agora;
    const fimMs = a.data_hora_fim ? new Date(a.data_hora_fim).getTime() : Infinity;
    if (fimMs > startMs) return agora;
  }
  return { inicio: new Date(startMs).toISOString(), peloStart: true };
}

/** "07:02" */
export const horaCurta = (iso: string) =>
  new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
