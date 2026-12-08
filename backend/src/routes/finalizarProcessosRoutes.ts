/**
 * Finalizar processos esquecidos abertos — rota isolada, SOMENTE Master.
 *
 *   GET  /api/finalizar-processos            → processos ainda abertos/pausados
 *   POST /api/finalizar-processos {ids, motivo, fim?} → encerra as sessões abertas
 *        no horário informado (ou agora) e marca o processo como FINALIZADO.
 * Fica registrado no AuditLog. Não muda a estrutura do banco.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireRole('Master'));
const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

router.get('/', seguro(async (_req, res) => {
  const lista = await prisma.processoOperacional.findMany({
    where: { status: { not: 'FINALIZADO' } },
    orderBy: { criadoEm: 'asc' },
    include: { sessoes: { select: { colaboradorNome: true, inicio: true, fim: true, status: true } } },
  });
  res.json(lista.map(p => ({
    id: p.id, numeroProcesso: p.numeroProcesso, cliente: p.cliente, cacamba: p.cacamba, rua: p.rua,
    galpao: p.galpao, pesoKg: p.pesoKg, status: p.status, criadoEm: p.criadoEm,
    pessoas: new Set(p.sessoes.map(s => s.colaboradorNome.trim().toLowerCase())).size,
    sessoesAbertas: p.sessoes.filter(s => !s.fim).length,
    ultimaAtividade: p.sessoes.reduce<Date>((m, s) => { const t = s.fim ?? s.inicio; return t > m ? t : m; }, p.criadoEm),
  })));
}));

const corpo = z.object({
  ids: z.array(z.string().min(1)).min(1).max(200),
  motivo: z.string().trim().min(5, 'Informe o motivo (mín. 5 letras).').max(300),
  fim: z.string().datetime().optional(),
});

router.post('/', seguro(async (req, res) => {
  const { ids, motivo, fim } = corpo.parse(req.body);
  const quando = fim ? new Date(fim) : new Date();
  if (quando.getTime() > Date.now() + 60_000) { res.status(400).json({ error: 'O horário de encerramento não pode ser no futuro.' }); return; }
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  const procs = await prisma.processoOperacional.findMany({ where: { id: { in: ids }, status: { not: 'FINALIZADO' } } });
  let finalizados = 0;
  for (const p of procs) {
    await prisma.$transaction(async tx => {
      // Sessão aberta que começou depois do horário informado termina no próprio início (0 h).
      const abertas = await tx.sessaoOperador.findMany({ where: { processoId: p.id, fim: null } });
      for (const s of abertas) {
        await tx.sessaoOperador.update({
          where: { id: s.id },
          data: { fim: s.inicio > quando ? s.inicio : quando, status: 'FINALIZADO', motivoParada: 'Finalizado pelo Master' },
        });
      }
      const extra = p.status === 'EM_ANDAMENTO' && p.execucaoIniciadaEm && quando > p.execucaoIniciadaEm
        ? BigInt(quando.getTime() - p.execucaoIniciadaEm.getTime()) : 0n;
      await tx.processoOperacional.update({
        where: { id: p.id },
        data: { status: 'FINALIZADO', finalizadoEm: quando, tempoExecucaoMs: p.tempoExecucaoMs + extra,
          execucaoIniciadaEm: null, pausadoEm: null, atualizadoPor: autor },
      });
      await tx.auditLog.create({
        data: { entidade: 'ProcessoOperacional', entidadeId: p.id, acao: 'FINALIZADO_MASTER', autor,
          payload: JSON.stringify({ motivo, fim: quando.toISOString(), sessoesEncerradas: abertas.length, numero: p.numeroProcesso, rua: p.rua }) },
      });
    }, { timeout: 20_000 });
    finalizados++;
  }
  res.json({ finalizados });
}));

export default router;
