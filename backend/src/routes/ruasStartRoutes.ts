/**
 * Start em lote das ruas (pedido do Renan, dez/2026).
 *
 * Um apontador só não consegue cadastrar todo mundo de uma vez. Então ele escolhe as
 * ruas que vão rodar e dá "Start": o horário fica gravado. Depois ele abre o processo e
 * cadastra os colaboradores um por um, sem pressa — o processo e a 1ª entrada de cada
 * colaborador começam no horário do start, não na hora do cadastro.
 *
 * Iniciar é operação do dia (livre para todos os perfis). Cancelar um start é exclusão
 * de dado lançado: só o Master.
 *
 *   GET    /api/operations/ruas-start               → starts aguardando processo + os já ligados a processo aberto
 *   POST   /api/operations/ruas-start               → { ruas: string[], galpao? } dá start nas ruas livres
 *   POST   /api/operations/ruas-start/:id/vincular  → { processoId } o processo aberto na rua usa este start
 *   DELETE /api/operations/ruas-start/:id           → cancela um start sem processo (somente Master)
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

const router = Router();
const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const RUA = /^2\.(0[1-9]|1[0-2])\/0[12]$/;
/** "2.05" (antigo, sem posição) é a posição /01. */
const normalizar = (r: string) => (/^2\.(0[1-9]|1[0-2])$/.test(r.trim()) ? `${r.trim()}/01` : r.trim());
const usuario = (req: Request) => req.authUser?.usuario ?? 'SISTEMA';

type Start = { id: string; rua: string; galpao: string | null; iniciadoEm: Date; status: string; processoId: string | null; iniciadoPor: string };
const paraTela = (s: Start) => ({
  id: s.id, rua: s.rua, galpao: s.galpao, iniciado_em: s.iniciadoEm.toISOString(),
  status: s.status, processo_id: s.processoId, iniciado_por: s.iniciadoPor,
});

router.get('/', seguro(async (_req, res) => {
  const abertos = await prisma.ruaStart.findMany({ where: { status: 'ABERTO' }, orderBy: { iniciadoEm: 'asc' } });
  const processosAbertos = await prisma.processoOperacional.findMany({ where: { status: { not: 'FINALIZADO' } }, select: { id: true } });
  const usados = processosAbertos.length
    ? await prisma.ruaStart.findMany({ where: { status: 'USADO', processoId: { in: processosAbertos.map(p => p.id) } } })
    : [];
  res.json([...abertos, ...usados].map(paraTela));
}));

const iniciarSchema = z.object({
  ruas: z.array(z.string().transform(normalizar).pipe(z.string().regex(RUA, 'Rua inválida.'))).min(1, 'Escolha pelo menos uma rua.').max(24),
  galpao: z.string().trim().max(40).optional().nullable(),
});

router.post('/', seguro(async (req, res) => {
  const { ruas, galpao } = iniciarSchema.parse(req.body);
  const autor = usuario(req);
  const agora = new Date();
  const unicas = [...new Set(ruas)];
  // Rua com start aguardando ou com processo aberto não recebe outro start.
  const [jaIniciadas, processosAbertos] = await Promise.all([
    prisma.ruaStart.findMany({ where: { status: 'ABERTO', rua: { in: unicas } }, select: { rua: true } }),
    prisma.processoOperacional.findMany({ where: { status: { not: 'FINALIZADO' } }, select: { rua: true } }),
  ]);
  const ocupadas = new Set([...jaIniciadas.map(s => s.rua), ...processosAbertos.map(p => normalizar(p.rua))]);
  const livres = unicas.filter(r => !ocupadas.has(r));
  const criados: Start[] = [];
  for (const rua of livres) {
    const s = await prisma.ruaStart.create({ data: { rua, galpao: galpao || null, iniciadoEm: agora, iniciadoPor: autor } });
    criados.push(s);
  }
  if (criados.length) {
    await prisma.auditLog.create({
      data: { entidade: 'RuaStart', entidadeId: criados.map(s => s.id).join(','), acao: 'CREATE', autor, payload: JSON.stringify({ ruas: livres, galpao, iniciadoEm: agora }) },
    });
  }
  res.status(201).json({ criados: criados.map(paraTela), ignoradas: unicas.filter(r => ocupadas.has(r)) });
}));

router.post('/:id/vincular', seguro(async (req, res) => {
  const { processoId } = z.object({ processoId: z.string().min(1).max(100) }).parse(req.body);
  const s = await prisma.ruaStart.findUnique({ where: { id: String(req.params.id) } });
  if (!s || s.status === 'CANCELADO') { res.status(404).json({ error: 'Start não encontrado.' }); return; }
  if (s.status === 'USADO' && s.processoId !== processoId) { res.status(409).json({ error: 'Este start já foi usado por outro processo.' }); return; }
  const atualizado = await prisma.ruaStart.update({ where: { id: s.id }, data: { status: 'USADO', processoId } });
  await prisma.auditLog.create({ data: { entidade: 'RuaStart', entidadeId: s.id, acao: 'UPDATE', autor: usuario(req), payload: JSON.stringify({ processoId }) } });
  res.json(paraTela(atualizado));
}));

router.delete('/:id', seguro(async (req, res) => {
  if (req.authUser?.perfil !== 'Master') { res.status(403).json({ error: 'Só o Master cancela um start.' }); return; }
  const s = await prisma.ruaStart.findUnique({ where: { id: String(req.params.id) } });
  if (!s) { res.status(404).json({ error: 'Start não encontrado.' }); return; }
  if (s.status !== 'ABERTO') { res.status(409).json({ error: 'Esta rua já tem processo aberto com este start.' }); return; }
  await prisma.ruaStart.update({ where: { id: s.id }, data: { status: 'CANCELADO' } });
  await prisma.auditLog.create({ data: { entidade: 'RuaStart', entidadeId: s.id, acao: 'SOFT_DELETE', autor: usuario(req), payload: JSON.stringify(paraTela(s)) } });
  res.status(204).end();
}));

export default router;
