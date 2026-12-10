/**
 * Monte e Umidade — execuções com vários processos (caçambas).
 *
 * Uma EXECUÇÃO tem a equipe (nome + função), o horário (início, fim, almoço) e a
 * lista de processos feitos nesse período (cliente, nº processo, caçamba, material,
 * peso, rua e condição: molhado, seco ou úmido). Assim dá para saber quantas
 * caçambas e processos houve por dia e quantas horas a equipe levou.
 *
 *   GET    /api/operations/monte-umidade/execucoes?mes=AAAA-MM&tipo=MONTE|UMIDADE
 *   POST   /api/operations/monte-umidade/execucoes          → nova execução (qualquer perfil)
 *   PUT    /api/operations/monte-umidade/execucoes/:id      → edita (somente Master; os outros perfis
 *                                                              pedem em /api/operations/solicitacoes)
 *   DELETE /api/operations/monte-umidade/execucoes/:id      → exclui (somente Master)
 *
 * Fica dentro de /api/operations para que o apontador (perfil de campo) possa usar.
 * Toda criação/edição/exclusão fica registrada no AuditLog.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

const router = Router();

const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const ENTIDADE = 'ExecucaoMonteUmidade';
const iso = z.string().datetime();
const TIPOS = ['MONTE', 'UMIDADE'] as const;
const CONDICOES = ['MOLHADO', 'SECO', 'UMIDO'] as const;
const espacos = (s: string) => s.replace(/\s+/g, ' ').trim();

const processoSchema = z.object({
  cliente: z.string().transform(espacos).pipe(z.string().min(2, 'Informe o cliente de cada processo.').max(160)),
  numeroProcesso: z.string().transform(espacos).pipe(z.string().min(1, 'Informe o nº de cada processo.').max(100)),
  cacamba: z.string().transform(espacos).pipe(z.string().min(1, 'Informe a caçamba de cada processo.').max(100)),
  material: z.string().transform(espacos).pipe(z.string().min(1, 'Informe o material de cada processo.').max(100)),
  pesoKg: z.number().nonnegative().max(1_000_000),
  rua: z.string().transform(espacos).pipe(z.string().max(40)).default(''),
  condicao: z.enum(CONDICOES).default('SECO'),
});

const execucaoSchema = z.object({
  tipo: z.enum(TIPOS).default('MONTE'),
  inicio: iso,
  fim: iso.nullable().optional(),
  almocoMin: z.number().int().min(0).max(24 * 60).default(0),
  operadores: z.array(z.string().max(200)).max(50).default([]),
  galpao: z.enum(['G1', 'G2', 'G3', 'G4']).nullable().optional(),
  observacao: z.string().trim().max(500).nullable().optional(),
  processos: z.array(processoSchema).min(1, 'Adicione pelo menos um processo.').max(200),
});

type Execucao = z.infer<typeof execucaoSchema>;

function validarHorarios(e: Execucao): string | null {
  const ini = new Date(e.inicio).getTime();
  const agora = Date.now() + 5 * 60_000;
  if (ini > agora) return 'Não é possível lançar horários no futuro.';
  if (e.fim) {
    const fim = new Date(e.fim).getTime();
    if (!(fim > ini)) return 'O fim precisa ser depois do início.';
    if (fim > agora) return 'Não é possível lançar horários no futuro.';
    if (e.almocoMin * 60_000 >= fim - ini) return 'O almoço não pode ser maior que o tempo da execução.';
  }
  return null;
}

function listaOperadores(nomes: string[]): string[] {
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const n of nomes) {
    const nome = espacos(n);
    if (!nome || vistos.has(nome.toLowerCase())) continue;
    vistos.add(nome.toLowerCase());
    lista.push(nome);
  }
  return lista;
}

function dadosExecucao(e: Execucao) {
  return {
    tipo: e.tipo,
    inicio: new Date(e.inicio),
    fim: e.fim ? new Date(e.fim) : null,
    almocoMin: e.almocoMin ?? 0,
    operadores: listaOperadores(e.operadores),
    galpao: e.galpao ?? null,
    observacao: e.observacao || null,
  };
}

/** Processos gravados com os dados da execução (colunas antigas preenchidas por compatibilidade). */
function dadosProcessos(e: Execucao) {
  const exec = dadosExecucao(e);
  return e.processos.map((p, ordem) => ({
    ...p,
    cliente: p.cliente.toUpperCase(),
    material: p.material.toUpperCase(),
    molhado: p.condicao === 'MOLHADO',
    ordem,
    tipo: exec.tipo,
    inicio: exec.inicio,
    fim: exec.fim,
    almocoMin: exec.almocoMin,
    operadores: exec.operadores,
    operador1: exec.operadores[0] ?? null,
    operador2: exec.operadores[1] ?? null,
    galpao: exec.galpao,
  }));
}

function intervaloDoMes(mes?: unknown): { de: Date; ate: Date } {
  const m = typeof mes === 'string' && /^\d{4}-\d{2}$/.test(mes) ? mes : null;
  const agora = new Date();
  const ano = m ? Number(m.slice(0, 4)) : agora.getFullYear();
  const mesIdx = m ? Number(m.slice(5, 7)) - 1 : agora.getMonth();
  // Margem de 1 dia em cada lado por causa do fuso (Brasil -03:00); o front filtra pelo mês local.
  return { de: new Date(Date.UTC(ano, mesIdx, 1) - 86_400_000), ate: new Date(Date.UTC(ano, mesIdx + 1, 1) + 86_400_000) };
}

const comProcessos = { processos: { orderBy: { ordem: 'asc' as const } } };

/** ?de=AAAA-MM-DD&ate=AAAA-MM-DD (BI Executivo) — com margem de 1 dia por causa do fuso; o front filtra pelo dia local. */
function intervaloDeDatas(de?: unknown, ate?: unknown): { de: Date; ate: Date } | null {
  const ok = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!ok(de) || !ok(ate)) return null;
  const ini = Date.parse(`${de}T00:00:00Z`);
  const fim = Date.parse(`${ate}T00:00:00Z`);
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim < ini) return null;
  return { de: new Date(ini - 86_400_000), ate: new Date(fim + 2 * 86_400_000) };
}

router.get('/execucoes', seguro(async (req, res) => {
  const { de, ate } = intervaloDeDatas(req.query.de, req.query.ate) ?? intervaloDoMes(req.query.mes);
  const tipo = TIPOS.includes(req.query.tipo as (typeof TIPOS)[number]) ? String(req.query.tipo) : undefined;
  const execucoes = await prisma.execucaoMonteUmidade.findMany({
    where: { inicio: { gte: de, lt: ate }, ...(tipo ? { tipo } : {}) },
    orderBy: [{ inicio: 'asc' }, { createdAt: 'asc' }],
    include: comProcessos,
    take: 5000,
  });
  res.json(execucoes);
}));

router.post('/execucoes', seguro(async (req, res) => {
  const e = execucaoSchema.parse(req.body);
  const erro = validarHorarios(e);
  if (erro) { res.status(400).json({ error: erro }); return; }
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  const criada = await prisma.execucaoMonteUmidade.create({
    data: {
      ...dadosExecucao(e),
      criadoPor: autor,
      processos: { create: dadosProcessos(e).map(p => ({ ...p, criadoPor: autor })) },
    },
    include: comProcessos,
  });
  await prisma.auditLog.create({ data: { entidade: ENTIDADE, entidadeId: criada.id, acao: 'CREATE', autor, payload: JSON.stringify(criada) } });
  res.status(201).json(criada);
}));

export async function editarExecucao(req: Request, res: Response) {
  const id = String(req.params.id);
  const atual = await prisma.execucaoMonteUmidade.findUnique({ where: { id }, include: comProcessos });
  if (!atual) { res.status(404).json({ error: 'Execução não encontrada.' }); return; }
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  if (req.authUser?.perfil !== 'Master') {
    res.status(403).json({ error: 'Correção de execução: envie o pedido para o Master aprovar.' }); return;
  }
  const e = execucaoSchema.parse(req.body);
  const erro = validarHorarios(e);
  if (erro) { res.status(400).json({ error: erro }); return; }
  const [, salva] = await prisma.$transaction([
    prisma.monteUmidade.deleteMany({ where: { execucaoId: id } }),
    prisma.execucaoMonteUmidade.update({
      where: { id },
      data: {
        ...dadosExecucao(e),
        atualizadoPor: autor,
        processos: { create: dadosProcessos(e).map(p => ({ ...p, criadoPor: atual.criadoPor, atualizadoPor: autor })) },
      },
      include: comProcessos,
    }),
  ]);
  await prisma.auditLog.create({
    data: { entidade: ENTIDADE, entidadeId: id, acao: 'UPDATE', autor, payload: JSON.stringify({ antes: atual, depois: salva }) },
  });
  res.json(salva);
}
router.put('/execucoes/:id', seguro(editarExecucao));

export async function excluirExecucao(req: Request, res: Response) {
  if (req.authUser?.perfil !== 'Master') { res.status(403).json({ error: 'Só o Master pode excluir execuções.' }); return; }
  const id = String(req.params.id);
  const atual = await prisma.execucaoMonteUmidade.findUnique({ where: { id }, include: comProcessos });
  if (!atual) { res.status(404).json({ error: 'Execução não encontrada.' }); return; }
  await prisma.$transaction([
    prisma.execucaoMonteUmidade.delete({ where: { id } }),
    prisma.auditLog.create({ data: { entidade: ENTIDADE, entidadeId: id, acao: 'DELETE', autor: req.authUser.usuario, payload: JSON.stringify(atual) } }),
  ]);
  res.status(204).end();
}
router.delete('/execucoes/:id', seguro(excluirExecucao));

export default router;
