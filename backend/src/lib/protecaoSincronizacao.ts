/**
 * protecaoSincronizacao.ts — impede que a cópia antiga de um tablet desfaça
 * correções do Master.
 *
 * Regras aplicadas ao PUT /api/operations/snapshot:
 *  1. Processo já FINALIZADO no banco não aceita mais alteração pela sincronização
 *     (só pela tela de correção do Master).
 *  2. Processo ou sessão EXCLUÍDO não volta: fica uma "lápide" no AuditLog
 *     (entidade + acao 'EXCLUIDO') e a sincronização ignora esse id.
 */
import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

export const ACAO_EXCLUIDO = 'EXCLUIDO';

export async function carregarBloqueios(tx: Prisma.TransactionClient, processIds: string[], sessionIds: string[]) {
  const [finalizados, lapides] = await Promise.all([
    processIds.length
      ? tx.processoOperacional.findMany({ where: { id: { in: processIds }, status: 'FINALIZADO' }, select: { id: true } })
      : Promise.resolve([]),
    processIds.length || sessionIds.length
      ? tx.auditLog.findMany({
          where: { acao: ACAO_EXCLUIDO, entidadeId: { in: [...processIds, ...sessionIds] } },
          select: { entidade: true, entidadeId: true },
        })
      : Promise.resolve([]),
  ]);
  return {
    processosFinalizados: new Set(finalizados.map(p => p.id)),
    processosExcluidos: new Set(lapides.filter(l => l.entidade === 'ProcessoOperacional').map(l => l.entidadeId)),
    sessoesExcluidas: new Set(lapides.filter(l => l.entidade === 'SessaoOperador').map(l => l.entidadeId)),
  };
}

/** Ids excluídos (para os aparelhos apagarem a cópia local ao abrir o app). */
export async function listarExcluidos() {
  const lapides = await prisma.auditLog.findMany({
    where: { acao: ACAO_EXCLUIDO, entidade: { in: ['ProcessoOperacional', 'SessaoOperador'] } },
    select: { entidade: true, entidadeId: true },
  });
  return {
    processos: lapides.filter(l => l.entidade === 'ProcessoOperacional').map(l => l.entidadeId),
    sessoes: lapides.filter(l => l.entidade === 'SessaoOperador').map(l => l.entidadeId),
  };
}

/** Para usar dentro de prisma.$transaction([...]). */
export function registrarExclusao(
  tx: typeof prisma,
  entidade: 'ProcessoOperacional' | 'SessaoOperador',
  id: string,
  autor: string,
  payload: unknown
) {
  return tx.auditLog.create({
    data: { entidade, entidadeId: id, acao: ACAO_EXCLUIDO, payload: JSON.stringify(payload), autor },
  });
}
