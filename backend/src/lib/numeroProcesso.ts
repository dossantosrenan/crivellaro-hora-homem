/**
 * Nº do processo é único (pedido do Renan, dez/2026: apareceram 2 processos com o mesmo nº).
 * Compara sem diferenciar maiúsculas/minúsculas e sem espaços nas pontas.
 * Processos excluídos saem da tabela, então o nº deles volta a ficar livre.
 */
import { prisma } from './prisma.js';

export async function processoComMesmoNumero(numero: string, ignorarId?: string) {
  const n = numero.trim();
  if (!n) return null;
  return prisma.processoOperacional.findFirst({
    where: {
      numeroProcesso: { equals: n, mode: 'insensitive' },
      ...(ignorarId ? { id: { not: ignorarId } } : {}),
    },
    select: { id: true, numeroProcesso: true, rua: true, status: true, criadoEm: true },
  });
}

export const mensagemDuplicado = (p: { numeroProcesso: string; rua: string; status: string }) =>
  `O processo #${p.numeroProcesso} já existe (rua ${p.rua}, ${p.status === 'FINALIZADO' ? 'finalizado' : 'aberto'}). ` +
  'Não pode repetir o nº do processo. Confira o número.';
