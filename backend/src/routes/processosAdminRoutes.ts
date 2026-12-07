/**
 * Correção de processos — rota isolada, SOMENTE Master.
 *
 *   GET    /api/processos-admin?busca=&status=          → lista processos com sessões
 *   PATCH  /api/processos-admin/:id                     → corrige dados do processo (inclui a rua)
 *   DELETE /api/processos-admin/:id?motivo=             → exclui processo, sessões e fotos
 *   POST   /api/processos-admin/excluir-lote {ids, motivo} → exclui vários processos de uma vez
 *   PATCH  /api/processos-admin/sessoes/:id             → corrige colaborador/horários de uma sessão
 *   DELETE /api/processos-admin/sessoes/:id?motivo=     → exclui uma sessão
 *
 * Toda correção exige um MOTIVO e fica no AuditLog com o "antes" e o "depois".
 * Exclusões deixam lápide para a sincronização dos tablets não recriar o dado.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireRole } from '../middleware/auth.js';
import { ACAO_EXCLUIDO, registrarExclusao } from '../lib/protecaoSincronizacao.js';

const router = Router();
router.use(requireRole('Master'));

const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const RUAS = Array.from({ length: 12 }, (_, i) => `2.${String(i + 1).padStart(2, '0')}`);
const motivoSchema = z.string().trim().min(5, 'Informe o motivo da correção (mín. 5 letras).').max(300);

const processoPatch = z.object({
  motivo: motivoSchema,
  numero_processo: z.string().trim().min(1).max(100).optional(),
  cacamba: z.string().trim().min(1).max(100).optional(),
  cliente_id: z.string().trim().min(1).max(160).optional(),
  material: z.string().trim().min(1).max(100).optional(),
  peso_kg: z.number().positive().max(1_000_000).optional(),
  rua: z.enum(RUAS as [string, ...string[]]).optional(),
  molhado: z.boolean().optional(),
  galpao: z.enum(['G1', 'G2', 'G3', 'G4']).optional(),
});

const sessaoPatch = z.object({
  motivo: motivoSchema,
  colaborador: z.string().trim().min(2).max(160).optional(),
  inicio: z.string().datetime().optional(),
  fim: z.string().datetime().nullable().optional(),
  desconto_almoco_min: z.number().int().min(0).max(600).optional(),
});

const autor = (req: Request) => req.authUser?.usuario ?? 'SISTEMA';
const valor = (v: unknown) => (v instanceof Date ? v.toISOString() : typeof v === 'bigint' ? v.toString() : v);

function diff(antes: Record<string, unknown>, depois: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(depois)
      .filter(([k, v]) => JSON.stringify(valor(antes[k])) !== JSON.stringify(valor(v)))
      .map(([k, v]) => [k, { antes: valor(antes[k]), depois: valor(v) }])
  );
}

router.get('/', seguro(async (req, res) => {
  const busca = z.string().trim().max(100).optional().parse(req.query.busca);
  const status = z.enum(['FINALIZADO', 'EM_ANDAMENTO', 'PAUSADO', 'TODOS']).optional().parse(req.query.status) ?? 'FINALIZADO';
  const processos = await prisma.processoOperacional.findMany({
    where: {
      ...(status !== 'TODOS' ? { status } : {}),
      ...(busca
        ? { OR: [
            { numeroProcesso: { contains: busca, mode: 'insensitive' as const } },
            { cacamba: { contains: busca, mode: 'insensitive' as const } },
            { cliente: { contains: busca, mode: 'insensitive' as const } },
            { rua: { contains: busca } },
          ] }
        : {}),
    },
    include: { sessoes: { orderBy: { inicio: 'asc' } } },
    orderBy: [{ finalizadoEm: 'desc' }, { criadoEm: 'desc' }],
    take: 100,
  });
  res.json(processos.map(p => ({
    id: p.id,
    numero_processo: p.numeroProcesso,
    cacamba: p.cacamba,
    cliente_id: p.cliente,
    material: p.material,
    peso_kg: p.pesoKg,
    rua: p.rua,
    molhado: p.molhado,
    galpao: p.galpao,
    status: p.status,
    criado_em: p.criadoEm.toISOString(),
    finalizado_em: p.finalizadoEm?.toISOString() ?? null,
    sessoes: p.sessoes.map(s => ({
      id: s.id,
      colaborador: s.colaboradorNome,
      inicio: s.inicio.toISOString(),
      fim: s.fim?.toISOString() ?? null,
      desconto_almoco_min: s.descontoAlmocoMin,
      status: s.status,
    })),
  })));
}));

router.patch('/sessoes/:id', seguro(async (req, res) => {
  const id = z.string().min(1).parse(req.params.id);
  const input = sessaoPatch.parse(req.body);
  const atual = await prisma.sessaoOperador.findUnique({ where: { id } });
  if (!atual) { res.status(404).json({ error: 'Sessão não encontrada.' }); return; }

  const data = {
    ...(input.colaborador !== undefined ? { colaboradorNome: input.colaborador } : {}),
    ...(input.inicio !== undefined ? { inicio: new Date(input.inicio) } : {}),
    ...(input.fim !== undefined ? { fim: input.fim ? new Date(input.fim) : null } : {}),
    ...(input.desconto_almoco_min !== undefined ? { descontoAlmocoMin: input.desconto_almoco_min } : {}),
  };
  const inicio = data.inicio ?? atual.inicio;
  const fim = 'fim' in data ? data.fim : atual.fim;
  if (fim && fim <= inicio) { res.status(400).json({ error: 'O fim precisa ser depois do início.' }); return; }

  const alterados = diff(atual as unknown as Record<string, unknown>, data);
  await prisma.$transaction([
    prisma.sessaoOperador.update({ where: { id }, data }),
    prisma.auditLog.create({
      data: { entidade: 'SessaoOperador', entidadeId: id, acao: 'CORRECAO_MASTER', autor: autor(req),
        payload: JSON.stringify({ motivo: input.motivo, alterados }) },
    }),
  ]);
  res.json({ ok: true, alterados });
}));

router.delete('/sessoes/:id', seguro(async (req, res) => {
  const id = z.string().min(1).parse(req.params.id);
  const motivo = motivoSchema.parse(req.query.motivo);
  const atual = await prisma.sessaoOperador.findUnique({ where: { id } });
  if (!atual) { res.status(404).json({ error: 'Sessão não encontrada.' }); return; }
  await prisma.$transaction([
    prisma.sessaoOperador.delete({ where: { id } }),
    registrarExclusao(prisma, 'SessaoOperador', id, autor(req), { motivo, sessao: atual }),
  ]);
  res.status(204).end();
}));

router.patch('/:id', seguro(async (req, res) => {
  const id = z.string().min(1).parse(req.params.id);
  const input = processoPatch.parse(req.body);
  const atual = await prisma.processoOperacional.findUnique({ where: { id } });
  if (!atual) { res.status(404).json({ error: 'Processo não encontrado.' }); return; }

  if (input.rua && input.rua !== atual.rua && atual.status !== 'FINALIZADO') {
    const ocupada = await prisma.processoOperacional.findFirst({
      where: { rua: input.rua, status: { not: 'FINALIZADO' }, id: { not: id } },
      select: { numeroProcesso: true },
    });
    if (ocupada) {
      res.status(409).json({ error: `A rua ${input.rua} já tem o processo #${ocupada.numeroProcesso} em andamento.` });
      return;
    }
  }

  const data = {
    ...(input.numero_processo !== undefined ? { numeroProcesso: input.numero_processo } : {}),
    ...(input.cacamba !== undefined ? { cacamba: input.cacamba } : {}),
    ...(input.cliente_id !== undefined ? { cliente: input.cliente_id } : {}),
    ...(input.material !== undefined ? { material: input.material } : {}),
    ...(input.peso_kg !== undefined ? { pesoKg: input.peso_kg } : {}),
    ...(input.rua !== undefined ? { rua: input.rua } : {}),
    ...(input.molhado !== undefined ? { molhado: input.molhado } : {}),
    ...(input.galpao !== undefined ? { galpao: input.galpao } : {}),
    atualizadoPor: autor(req),
  };
  const alterados = diff(atual as unknown as Record<string, unknown>, data);
  delete (alterados as Record<string, unknown>).atualizadoPor;

  await prisma.$transaction([
    prisma.processoOperacional.update({ where: { id }, data }),
    prisma.auditLog.create({
      data: { entidade: 'ProcessoOperacional', entidadeId: id, acao: 'CORRECAO_MASTER', autor: autor(req),
        payload: JSON.stringify({ motivo: input.motivo, alterados }) },
    }),
  ]);
  res.json({ ok: true, alterados });
}));

const loteSchema = z.object({
  ids: z.array(z.string().min(1).max(100)).min(1, 'Selecione pelo menos um processo.').max(2000),
  motivo: motivoSchema,
});

/** Exclui vários processos (sessões e fotos juntas), deixando lápide para os aparelhos não recriarem. */
router.post('/excluir-lote', seguro(async (req, res) => {
  const { ids, motivo } = loteSchema.parse(req.body);
  const existentes = await prisma.processoOperacional.findMany({ where: { id: { in: ids } }, include: { sessoes: true } });
  if (existentes.length === 0) { res.status(404).json({ error: 'Nenhum dos processos foi encontrado.' }); return; }
  const alvo = existentes.map(p => p.id);
  await prisma.$transaction([
    prisma.evidenciaOperacional.deleteMany({ where: { processoId: { in: alvo } } }),
    prisma.sessaoOperador.deleteMany({ where: { processoId: { in: alvo } } }),
    prisma.processoOperacional.deleteMany({ where: { id: { in: alvo } } }),
    prisma.auditLog.createMany({
      data: existentes.map(p => ({
        entidade: 'ProcessoOperacional',
        entidadeId: p.id,
        acao: ACAO_EXCLUIDO,
        autor: autor(req),
        payload: JSON.stringify({ motivo, lote: true, processo: { ...p, tempoExecucaoMs: p.tempoExecucaoMs.toString() } }),
      })),
    }),
  ]);
  res.json({ excluidos: alvo.length });
}));

router.delete('/:id', seguro(async (req, res) => {
  const id = z.string().min(1).parse(req.params.id);
  const motivo = motivoSchema.parse(req.query.motivo);
  const atual = await prisma.processoOperacional.findUnique({ where: { id }, include: { sessoes: true } });
  if (!atual) { res.status(404).json({ error: 'Processo não encontrado.' }); return; }
  await prisma.$transaction([
    prisma.evidenciaOperacional.deleteMany({ where: { processoId: id } }),
    prisma.sessaoOperador.deleteMany({ where: { processoId: id } }),
    prisma.processoOperacional.delete({ where: { id } }),
    registrarExclusao(prisma, 'ProcessoOperacional', id, autor(req), {
      motivo,
      processo: { ...atual, tempoExecucaoMs: atual.tempoExecucaoMs.toString() },
    }),
  ]);
  res.status(204).end();
}));

export default router;
