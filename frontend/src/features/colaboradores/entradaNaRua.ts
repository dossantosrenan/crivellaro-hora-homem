/**
 * entradaNaRua.ts — o que acontece com a pessoa nas OUTRAS ruas quando ela entra numa rua.
 *
 *  - Ativa em outra rua (e pediu transferência): a sessão de lá fecha agora como TRANSFERIDO.
 *  - Parada em outra rua (ex.: saiu para o almoço na 2.01 e voltou na 2.05): a última
 *    sessão de lá deixa de contar como "em pausa" (vira TRANSFERIDO, com o motivo e o
 *    destino). Assim ela não aparece em duas ruas ao mesmo tempo e o "Retomar" da rua
 *    antiga não a puxa de volta.
 * A mesma pessoa é reconhecida mesmo com grafia/função diferente (chaveColaborador).
 */
import type { AlocacaoOperador } from '../../services/sessionAllocationEngine';
import { chaveColaborador } from './identidadeColaborador.ts';

export function registrarEntradaNaRua(
  prev: AlocacaoOperador[],
  nova: AlocacaoOperador,
  transferirSeAtivo: boolean,
  agoraIso: string,
): AlocacaoOperador[] {
  const k = chaveColaborador(nova.operador_nome);
  // Última sessão da pessoa em cada processo.
  const ultimaPorProcesso = new Map<string, AlocacaoOperador>();
  for (const a of prev) {
    if (chaveColaborador(a.operador_nome) !== k) continue;
    const atual = ultimaPorProcesso.get(a.processo_id);
    if (!atual || new Date(a.data_hora_inicio).getTime() > new Date(atual.data_hora_inicio).getTime()) ultimaPorProcesso.set(a.processo_id, a);
  }
  const pausadasFora = new Set(
    [...ultimaPorProcesso.values()].filter(a => a.status === 'PAUSADO' && a.processo_id !== nova.processo_id).map(a => a.id)
  );
  const next = prev.map(a => {
    if (chaveColaborador(a.operador_nome) !== k) return a;
    if (transferirSeAtivo && a.status === 'ATIVO') {
      return { ...a, data_hora_fim: agoraIso, status: 'TRANSFERIDO' as const, motivo_parada: `Transferido para Rua ${nova.rua}` };
    }
    if (pausadasFora.has(a.id)) {
      return { ...a, status: 'TRANSFERIDO' as const, motivo_parada: `${a.motivo_parada || 'Pausa'} → foi para Rua ${nova.rua}` };
    }
    return a;
  });
  return [nova, ...next];
}
