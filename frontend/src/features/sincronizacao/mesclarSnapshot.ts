/**
 * mesclarSnapshot.ts — junta a cópia do aparelho com a do banco central ao abrir o app,
 * SEM perder o que o aparelho ainda não conseguiu salvar.
 *
 * Antes: o banco sempre vencia. Se o envio tinha falhado (ou a tela foi fechada antes de
 * enviar), uma rua finalizada no aparelho "voltava" a ficar aberta ao recarregar.
 *
 * Regras (por id):
 *  1. Processo FINALIZADO no banco → vale o banco (está travado; só o Master corrige).
 *  2. Aparelho com alterações pendentes (envio não confirmado) → vale o aparelho.
 *  3. Mesmo sem pendência, finalizar é um caminho sem volta: processo finalizado no
 *     aparelho e aberto no banco → vale o aparelho; sessão encerrada no aparelho e
 *     aberta no banco → vale o aparelho.
 *  4. Processo REABERTO pelo Master depois que o aparelho o finalizou → vale o banco.
 *  5. Senão → vale o banco.
 *  Itens excluídos pelo Master são descartados; itens só do aparelho são mantidos.
 */
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';

export const PENDENTE_KEY = 'crivellaro_hh_pendente_v1';

export interface SnapshotRemoto {
  processos: ProcessoCacamba[];
  alocacoes: AlocacaoOperador[];
  excluidos?: { processos: string[]; sessoes: string[] };
}

export function mesclarSnapshot(
  remoto: SnapshotRemoto,
  locaisP: ProcessoCacamba[],
  locaisA: AlocacaoOperador[],
  pendente: boolean,
) {
  const excluidosP = new Set(remoto.excluidos?.processos ?? []);
  const excluidosS = new Set(remoto.excluidos?.sessoes ?? []);
  const localP = new Map(locaisP.map(p => [p.id, p]));
  const localA = new Map(locaisA.map(a => [a.id, a]));
  const finalizadoNoBanco = new Set(remoto.processos.filter(p => p.status === 'FINALIZADO').map(p => p.id));

  const reabertoDepois = (r: ProcessoCacamba, l: ProcessoCacamba) =>
    !!r.reaberto_em && l.status === 'FINALIZADO' &&
    (!l.finalizado_em || new Date(l.finalizado_em).getTime() <= new Date(r.reaberto_em).getTime());
  const processos = remoto.processos.map(r => {
    const l = localP.get(r.id);
    if (!l || r.status === 'FINALIZADO' || reabertoDepois(r, l)) return r;
    if (pendente || l.status === 'FINALIZADO') return l;
    return r;
  });
  const idsRemotosP = new Set(remoto.processos.map(p => p.id));
  for (const l of locaisP) if (!idsRemotosP.has(l.id) && !excluidosP.has(l.id)) processos.push(l);

  const alocacoes = remoto.alocacoes.map(r => {
    const l = localA.get(r.id);
    if (!l || finalizadoNoBanco.has(r.processo_id)) return r;
    if (pendente || (l.data_hora_fim && !r.data_hora_fim)) return l;
    return r;
  });
  const idsRemotosA = new Set(remoto.alocacoes.map(a => a.id));
  for (const l of locaisA) {
    if (idsRemotosA.has(l.id) || excluidosS.has(l.id) || excluidosP.has(l.processo_id)) continue;
    // Processo travado no banco: sessão nova do aparelho não entra (o servidor recusaria).
    if (finalizadoNoBanco.has(l.processo_id)) continue;
    alocacoes.push(l);
  }

  // Há algo do aparelho que o banco ainda não tem? Então precisa reenviar.
  const remotosP = new Set<ProcessoCacamba>(remoto.processos);
  const remotosA = new Set<AlocacaoOperador>(remoto.alocacoes);
  const precisaEnviar = processos.some(p => !remotosP.has(p)) || alocacoes.some(a => !remotosA.has(a));

  return { processos, alocacoes, precisaEnviar };
}

export function lerPendente(): boolean {
  try { return localStorage.getItem(PENDENTE_KEY) === '1'; } catch { return false; }
}
export function marcarPendente(v: boolean) {
  try { v ? localStorage.setItem(PENDENTE_KEY, '1') : localStorage.removeItem(PENDENTE_KEY); } catch { /* sem armazenamento */ }
}
