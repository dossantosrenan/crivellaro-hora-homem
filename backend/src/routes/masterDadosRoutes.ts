/**
 * Editar / excluir qualquer cadastro ou apontamento — rota isolada, SOMENTE Master.
 *
 *   GET    /api/master-dados/:entidade?busca=        → lista (até 300 itens)
 *   PATCH  /api/master-dados/:entidade/:id           → edita {motivo, ...campos}
 *   DELETE /api/master-dados/:entidade/:id?motivo=   → exclui
 *
 * entidade: colaboradores | maquinas | ruas | atividades | apontamentos
 * Toda alteração exige MOTIVO e fica no AuditLog com o "antes" e o "depois".
 * Não muda nada no banco: usa as tabelas que já existem.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireRole('Master'));

const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const motivoSchema = z.string().trim().min(5, 'Informe o motivo (mín. 5 letras).').max(300);
const autor = (req: Request) => req.authUser?.usuario ?? 'SISTEMA';
const txt = (max = 160) => z.string().trim().min(1).max(max);

interface Config {
  modelo: 'colaborador' | 'maquina' | 'rua' | 'atividade' | 'apontamento';
  entidade: string;
  patch: z.ZodRawShape;
  busca: string[];
  ordem: Record<string, 'asc' | 'desc'>;
  include?: Record<string, unknown>;
}

const CONFIG: Record<string, Config> = {
  colaboradores: {
    modelo: 'colaborador', entidade: 'Colaborador', busca: ['nome', 'matricula', 'cargo'], ordem: { nome: 'asc' },
    patch: { nome: txt(), matricula: txt(60), cargo: txt(), turno: txt(30), ativo: z.boolean() },
  },
  maquinas: {
    modelo: 'maquina', entidade: 'Maquina', busca: ['nome', 'codigo', 'tipo'], ordem: { codigo: 'asc' },
    patch: { codigo: txt(60), nome: txt(), tipo: txt(), ativo: z.boolean() },
  },
  ruas: {
    modelo: 'rua', entidade: 'Rua', busca: ['codigo', 'nome', 'setor'], ordem: { codigo: 'asc' },
    patch: { codigo: txt(30), nome: txt(), setor: txt(), ativo: z.boolean() },
  },
  atividades: {
    modelo: 'atividade', entidade: 'Atividade', busca: ['nome', 'codigo'], ordem: { codigo: 'asc' },
    patch: { codigo: txt(60), nome: txt(), unidadeMedida: txt(20), metaPorHH: z.number().min(0).max(1_000_000), ativo: z.boolean() },
  },
  apontamentos: {
    modelo: 'apontamento', entidade: 'Apontamento', busca: ['observacao', 'status'], ordem: { inicio: 'desc' },
    include: { colaborador: { select: { nome: true } }, rua: { select: { codigo: true } }, atividade: { select: { nome: true } } },
    patch: {
      inicio: z.string().datetime().transform(v => new Date(v)),
      fim: z.string().datetime().nullable().transform(v => (v ? new Date(v) : null)),
      almocoDeduzidoMin: z.number().int().min(0).max(600),
      quantidade: z.number().min(0).max(10_000_000),
      status: z.enum(['EM_ANDAMENTO', 'CONCLUIDO', 'CANCELADO']),
      observacao: z.string().trim().max(500).nullable(),
    },
  },
};

function cfg(req: Request, res: Response): Config | null {
  const c = CONFIG[String(req.params.entidade)];
  if (!c) { res.status(404).json({ error: 'Tipo de dado desconhecido.' }); return null; }
  return c;
}
const delegate = (c: Config) => (prisma as any)[c.modelo];
const serial = (o: unknown) => JSON.parse(JSON.stringify(o));

router.get('/:entidade', seguro(async (req, res) => {
  const c = cfg(req, res); if (!c) return;
  const busca = String(req.query.busca ?? '').trim();
  let where: Record<string, unknown> | undefined;
  if (busca) {
    const ors: Record<string, unknown>[] = c.busca.map(f => ({ [f]: { contains: busca, mode: 'insensitive' } }));
    if (c.modelo === 'apontamento') {
      ors.push({ colaborador: { nome: { contains: busca, mode: 'insensitive' } } }, { rua: { codigo: { contains: busca } } });
    }
    where = { OR: ors };
  }
  const itens = await delegate(c).findMany({ where, orderBy: c.ordem, take: 300, include: c.include });
  res.json(itens);
}));

router.patch('/:entidade/:id', seguro(async (req, res) => {
  const c = cfg(req, res); if (!c) return;
  const body = z.object(c.patch).partial().extend({ motivo: motivoSchema }).parse(req.body);
  const { motivo, ...dados } = body as Record<string, unknown>;
  const antes = await delegate(c).findUnique({ where: { id: String(req.params.id) } });
  if (!antes) { res.status(404).json({ error: 'Registro não encontrado.' }); return; }
  const depois = await prisma.$transaction(async tx => {
    const atualizado = await (tx as any)[c.modelo].update({ where: { id: String(req.params.id) }, data: dados });
    await tx.auditLog.create({
      data: { entidade: c.entidade, entidadeId: String(req.params.id), acao: 'UPDATE_MASTER', autor: autor(req),
        payload: JSON.stringify({ motivo, antes: serial(antes), depois: serial(atualizado) }) },
    });
    return atualizado;
  });
  res.json(depois);
}));

router.delete('/:entidade/:id', seguro(async (req, res) => {
  const c = cfg(req, res); if (!c) return;
  const motivo = motivoSchema.parse(String(req.query.motivo ?? ''));
  const antes = await delegate(c).findUnique({ where: { id: String(req.params.id) } });
  if (!antes) { res.status(404).json({ error: 'Registro não encontrado.' }); return; }
  if (c.modelo !== 'apontamento') {
    const usados = await prisma.apontamento.count({ where: { [`${c.modelo}Id`]: String(req.params.id) } as any });
    if (usados > 0) {
      res.status(409).json({ error: `Não dá para excluir: tem ${usados} apontamento(s) ligado(s). Use "Desativar" ou exclua os apontamentos antes.` });
      return;
    }
  }
  await prisma.$transaction(async tx => {
    await (tx as any)[c.modelo].delete({ where: { id: String(req.params.id) } });
    await tx.auditLog.create({
      data: { entidade: c.entidade, entidadeId: String(req.params.id), acao: 'DELETE_MASTER', autor: autor(req),
        payload: JSON.stringify({ motivo, antes: serial(antes) }) },
    });
  });
  res.json({ ok: true });
}));

export default router;
