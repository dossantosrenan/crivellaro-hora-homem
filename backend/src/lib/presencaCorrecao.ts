/**
 * presencaCorrecao.ts — corrigir/excluir uma presença no galpão (aba Colaboradores, dez/2026).
 *
 * Segue a regra do Renan (PR 29): Master aplica na hora; os demais perfis viram pedido
 * (SolicitacaoCorrecao PRESENCA_CORRIGIR / PRESENCA_EXCLUIR) que o Master aprova. Os dois
 * caminhos passam por aqui (mesmas validações e AuditLog).
 */
import { z } from 'zod';
import { prisma } from './prisma.js';
import { hojeBrasilia } from './colaboradoresDia.js';

export const TIPOS_PRESENCA = ['PRESENCA_CORRIGIR', 'PRESENCA_EXCLUIR'] as const;
export type TipoPresenca = (typeof TIPOS_PRESENCA)[number];
export const ehTipoPresenca = (t: string): t is TipoPresenca => (TIPOS_PRESENCA as readonly string[]).includes(t);

export const correcaoPresencaSchema = z.object({
  colaborador: z.string().transform(s => s.replace(/\s+/g, ' ').trim()).pipe(z.string().min(2).max(200)).optional(),
  inicio: z.string().datetime({ offset: true }).optional(),
  fim: z.string().datetime({ offset: true }).nullable().optional(),
});

const fmt = (d: Date) => d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Como a presença está agora (o "antes" do pedido). */
export async function fotografarPresenca(id: string): Promise<{ antes: unknown; resumo: string }> {
  const p = await prisma.presencaGalpao.findUnique({ where: { id } });
  if (!p) return { antes: null, resumo: 'Presença no galpão (não encontrada)' };
  return {
    antes: { colaborador: p.colaborador, galpao: p.galpao, inicio: p.inicio.toISOString(), fim: p.fim?.toISOString() ?? null, motivoFim: p.motivoFim },
    resumo: `${p.colaborador} • ${p.galpao} (sem processo) • entrada ${fmt(p.inicio)}`,
  };
}

/** Confere o pedido antes de gravar (também ao criar o pedido, para avisar já). */
export async function validarPresenca(tipo: TipoPresenca, id: string, depois: unknown): Promise<string | null> {
  const p = await prisma.presencaGalpao.findUnique({ where: { id } });
  if (!p) return 'Presença não encontrada (pode já ter sido excluída).';
  if (tipo === 'PRESENCA_EXCLUIR') return null;
  const d = correcaoPresencaSchema.parse(depois ?? {});
  const inicio = d.inicio ? new Date(d.inicio) : p.inicio;
  const fim = d.fim === undefined ? p.fim : d.fim === null ? null : new Date(d.fim);
  if (inicio.getTime() > Date.now() + 60_000) return 'A entrada não pode ser no futuro.';
  if (fim) {
    if (fim.getTime() <= inicio.getTime()) return 'A saída precisa ser depois da entrada.';
    if (fim.getTime() > Date.now() + 60_000) return 'A saída não pode ser no futuro.';
    if (hojeBrasilia(fim) !== hojeBrasilia(inicio)) return 'Entrada e saída precisam ser no mesmo dia (hora não atravessa a noite).';
  }
  return null;
}

/** Aplica (Master ou pedido aprovado). */
export async function aplicarPresenca(tipo: TipoPresenca, id: string, depois: unknown, motivo: string, autor: string) {
  const erro = await validarPresenca(tipo, id, depois);
  if (erro) return { status: 409, corpo: { error: erro } };
  const antes = await prisma.presencaGalpao.findUniqueOrThrow({ where: { id } });
  if (tipo === 'PRESENCA_EXCLUIR') {
    await prisma.$transaction([
      prisma.presencaGalpao.delete({ where: { id } }),
      prisma.auditLog.create({ data: { entidade: 'PresencaGalpao', entidadeId: id, acao: 'EXCLUIR_PRESENCA', autor, payload: JSON.stringify({ motivo, antes }) } }),
    ]);
    return { status: 200, corpo: { ok: true } };
  }
  const d = correcaoPresencaSchema.parse(depois ?? {});
  const data: { colaborador?: string; inicio?: Date; fim?: Date | null; motivoFim?: string | null } = {};
  if (d.colaborador) data.colaborador = d.colaborador;
  if (d.inicio) data.inicio = new Date(d.inicio);
  if (d.fim !== undefined) {
    data.fim = d.fim ? new Date(d.fim) : null;
    if (d.fim === null) data.motivoFim = null;
    else if (!antes.fim) data.motivoFim = 'Saída corrigida';
  }
  const depoisRow = await prisma.$transaction(async tx => {
    const r = await tx.presencaGalpao.update({ where: { id }, data });
    await tx.auditLog.create({ data: { entidade: 'PresencaGalpao', entidadeId: id, acao: 'CORRIGIR_PRESENCA', autor, payload: JSON.stringify({ motivo, antes, depois: r }) } });
    return r;
  });
  return { status: 200, corpo: depoisRow };
}
