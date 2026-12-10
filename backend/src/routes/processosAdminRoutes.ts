/**
 * Correção de processos — rota isolada, SOMENTE Master.
 * Os outros perfis pedem a correção em /api/operations/solicitacoes; quando o Master
 * aprova, a mudança é aplicada por estas mesmas funções (veja `executarCorrecao`).
 *
 *   GET    /api/processos-admin?busca=&status=          → lista processos com sessões
 *   PATCH  /api/processos-admin/:id                     → corrige dados do processo (rua, datas de início/fim)
 *   POST   /api/processos-admin/:id/reabrir {motivo}    → reabre um processo finalizado (volta para a rua, pausado)
 *   POST   /api/processos-admin/:id/sessoes             → inclui uma entrada/saída de colaborador
 *   DELETE /api/processos-admin/:id?motivo=             → exclui processo, sessões e fotos
 *   POST   /api/processos-admin/excluir-lote {ids, motivo} → exclui vários processos de uma vez
 *   PATCH  /api/processos-admin/sessoes/:id             → corrige colaborador/função/horários/motivo da parada de uma sessão
 *   DELETE /api/processos-admin/sessoes/:id?motivo=     → exclui uma sessão
 *
 * Toda correção exige um MOTIVO e fica no AuditLog com o "antes" e o "depois".
 * Exclusões deixam lápide para a sincronização dos tablets não recriar o dado.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireRole } from '../middleware/auth.js';
import { ACAO_EXCLUIDO, ACAO_REABERTO, registrarExclusao } from '../lib/protecaoSincronizacao.js';
import { RUAS_PRODUCAO } from '../lib/ruas.js';
import { mensagemDuplicado, processoComMesmoNumero } from '../lib/numeroProcesso.js';

const router = Router();
router.use(requireRole('Master'));

const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const RUAS = RUAS_PRODUCAO;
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
  /** Dia e hora (com segundos) em que o processo começou / terminou. */
  criado_em: z.string().datetime().optional(),
  finalizado_em: z.string().datetime().optional(),
});

const novaSessao = z.object({
  motivo: motivoSchema,
  colaborador: z.string().trim().min(2).max(160),
  inicio: z.string().datetime(),
  fim: z.string().datetime().nullable(),
  desconto_almoco_min: z.number().int().min(0).max(600).default(0),
  motivo_parada: z.string().trim().max(240).nullable().optional(),
});

const sessaoPatch = z.object({
  motivo: motivoSchema,
  colaborador: z.string().trim().min(2).max(160).optional(),
  inicio: z.string().datetime().optional(),
  fim: z.string().datetime().nullable().optional(),
  desconto_almoco_min: z.number().int().min(0).max(600).optional(),
  /** Motivo da parada ao sair (vazio/null = sem motivo). */
  motivo_parada: z.string().trim().max(240).nullable().optional(),
});

const funcaoDoNome = (nome: string) => /\bempilhadeirista\b/i.test(nome) ? 'Empilhadeirista'
  : /\btratorista\b/i.test(nome) ? 'Tratorista' : 'Operador';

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
      motivo: s.motivoParada ?? null,
    })),
  })));
}));

async function patchSessao(req: Request, res: Response) {
  const id = z.string().min(1).parse(req.params.id);
  const input = sessaoPatch.parse(req.body);
  const atual = await prisma.sessaoOperador.findUnique({ where: { id } });
  if (!atual) { res.status(404).json({ error: 'Sessão não encontrada.' }); return; }

  const data = {
    ...(input.colaborador !== undefined ? { colaboradorNome: input.colaborador, funcao: funcaoDoNome(input.colaborador) } : {}),
    ...(input.motivo_parada !== undefined ? { motivoParada: input.motivo_parada || null } : {}),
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
}
router.patch('/sessoes/:id', seguro(patchSessao));

async function excluirSessao(req: Request, res: Response) {
  const id = z.string().min(1).parse(req.params.id);
  const motivo = motivoSchema.parse(req.query.motivo);
  const atual = await prisma.sessaoOperador.findUnique({ where: { id } });
  if (!atual) { res.status(404).json({ error: 'Sessão não encontrada.' }); return; }
  await prisma.$transaction([
    prisma.sessaoOperador.delete({ where: { id } }),
    registrarExclusao(prisma, 'SessaoOperador', id, autor(req), { motivo, sessao: atual }),
  ]);
  res.status(204).end();
}
router.delete('/sessoes/:id', seguro(excluirSessao));

async function patchProcesso(req: Request, res: Response) {
  const id = z.string().min(1).parse(req.params.id);
  const input = processoPatch.parse(req.body);
  const atual = await prisma.processoOperacional.findUnique({ where: { id } });
  if (!atual) { res.status(404).json({ error: 'Processo não encontrado.' }); return; }

  if (input.numero_processo !== undefined && input.numero_processo.toUpperCase() !== atual.numeroProcesso.trim().toUpperCase()) {
    const repetido = await processoComMesmoNumero(input.numero_processo, id);
    if (repetido) { res.status(409).json({ error: mensagemDuplicado(repetido) }); return; }
  }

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

  const criadoEm = input.criado_em ? new Date(input.criado_em) : atual.criadoEm;
  const finalizadoEm = input.finalizado_em ? new Date(input.finalizado_em) : atual.finalizadoEm;
  if (input.finalizado_em && atual.status !== 'FINALIZADO') {
    res.status(400).json({ error: 'Só processo finalizado tem data de fim. Para encerrar, use "Finalizar Rua".' });
    return;
  }
  if (finalizadoEm && finalizadoEm <= criadoEm) {
    res.status(400).json({ error: 'A data/hora de fim precisa ser depois da de início.' });
    return;
  }
  if (criadoEm.getTime() > Date.now() + 5 * 60_000 || (finalizadoEm && finalizadoEm.getTime() > Date.now() + 5 * 60_000)) {
    res.status(400).json({ error: 'Data/hora no futuro.' });
    return;
  }

  const data = {
    ...(input.criado_em !== undefined ? { criadoEm } : {}),
    ...(input.finalizado_em !== undefined ? { finalizadoEm } : {}),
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
}
router.patch('/:id', seguro(patchProcesso));

/**
 * Reabre um processo finalizado para corrigir horários ou continuar o trabalho.
 * Volta para a rua PAUSADO (o relógio não corre até alguém retomar no Centro de Operação).
 */
router.post('/:id/reabrir', seguro(async (req, res) => {
  const id = z.string().min(1).parse(req.params.id);
  const { motivo } = z.object({ motivo: motivoSchema }).parse(req.body);
  const atual = await prisma.processoOperacional.findUnique({ where: { id } });
  if (!atual) { res.status(404).json({ error: 'Processo não encontrado.' }); return; }
  if (atual.status !== 'FINALIZADO') { res.status(400).json({ error: 'Este processo já está aberto.' }); return; }
  const ocupada = await prisma.processoOperacional.findFirst({
    where: { rua: atual.rua, status: { not: 'FINALIZADO' }, id: { not: id } },
    select: { numeroProcesso: true },
  });
  if (ocupada) {
    res.status(409).json({
      error: `A rua ${atual.rua} já tem o processo #${ocupada.numeroProcesso} aberto. Finalize-o ou troque a rua deste processo antes de reabrir.`,
    });
    return;
  }
  const agora = new Date();
  await prisma.$transaction([
    prisma.processoOperacional.update({
      where: { id },
      data: { status: 'PAUSADO', finalizadoEm: null, pausadoEm: agora, execucaoIniciadaEm: null, atualizadoPor: autor(req) },
    }),
    prisma.auditLog.create({
      data: { entidade: 'ProcessoOperacional', entidadeId: id, acao: ACAO_REABERTO, autor: autor(req),
        payload: JSON.stringify({ motivo, finalizadoEmAntes: atual.finalizadoEm?.toISOString() ?? null }) },
    }),
  ]);
  res.json({ ok: true, status: 'PAUSADO' });
}));

/** Inclui uma entrada/saída de colaborador (ex.: alguém que trabalhou e não foi apontado). */
async function incluirSessao(req: Request, res: Response) {
  const processoId = z.string().min(1).parse(req.params.id);
  const input = novaSessao.parse(req.body);
  const processo = await prisma.processoOperacional.findUnique({ where: { id: processoId } });
  if (!processo) { res.status(404).json({ error: 'Processo não encontrado.' }); return; }
  const inicio = new Date(input.inicio);
  const fim = input.fim ? new Date(input.fim) : null;
  if (fim && fim <= inicio) { res.status(400).json({ error: 'O fim precisa ser depois do início.' }); return; }
  if (!fim && processo.status === 'FINALIZADO') {
    res.status(400).json({ error: 'Processo finalizado: informe o fim (ou reabra o processo).' }); return;
  }
  const id = `aloc-master-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const funcao = funcaoDoNome(input.colaborador);
  await prisma.$transaction([
    prisma.sessaoOperador.create({
      data: {
        id, processoId, colaboradorNome: input.colaborador, funcao, inicio, fim,
        descontoAlmocoMin: input.desconto_almoco_min,
        status: fim ? (input.motivo_parada ? 'PAUSADO' : 'FINALIZADO') : 'ATIVO',
        motivoParada: input.motivo_parada ?? null,
      },
    }),
    prisma.auditLog.create({
      data: { entidade: 'SessaoOperador', entidadeId: id, acao: 'INCLUSAO_MASTER', autor: autor(req),
        payload: JSON.stringify({ motivo: input.motivo, processoId, colaborador: input.colaborador, inicio: input.inicio, fim: input.fim }) },
    }),
  ]);
  res.status(201).json({ ok: true, id });
}
router.post('/:id/sessoes', seguro(incluirSessao));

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

async function excluirProcesso(req: Request, res: Response) {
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
}
router.delete('/:id', seguro(excluirProcesso));

/** Funções de correção, para aplicar um pedido aprovado pelo Master. */
const ACOES = { patchSessao, excluirSessao, patchProcesso, incluirSessao, excluirProcesso } as const;
export type AcaoCorrecao = keyof typeof ACOES;

/**
 * Roda uma correção como se fosse a chamada HTTP do Master (mesmas validações e auditoria).
 * `autor` fica registrado como "master (pedido de fulano)".
 */
export async function executarCorrecao(
  acao: AcaoCorrecao,
  entrada: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown; autor: string },
): Promise<{ status: number; corpo: unknown }> {
  return new Promise((resolve, reject) => {
    let status = 200;
    const res = {
      status(n: number) { status = n; return res; },
      json(corpo: unknown) { resolve({ status, corpo }); return res; },
      end() { resolve({ status, corpo: null }); return res; },
    } as unknown as Response;
    const req = {
      params: entrada.params ?? {}, query: entrada.query ?? {}, body: entrada.body ?? {},
      authUser: { usuario: entrada.autor, perfil: 'Master' },
    } as unknown as Request;
    ACOES[acao](req, res).catch(reject);
  });
}

export default router;
