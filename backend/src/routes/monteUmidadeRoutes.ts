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
 *   POST   /api/operations/monte-umidade/execucoes/:id/operacao → operação do dia, livre para todos enquanto a
 *                                                              execução está EM ABERTO: {acao:'finalizar'} (fim = agora)
 *                                                              ou {acao:'almoco', almocoMin}. Depois de finalizada, vira pedido.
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
  /**
   * Horário próprio do processo (caçamba). Sem início = o mesmo da execução.
   * Fim vazio = processo ainda em andamento (a hora final só se sabe quando a prensa termina).
   */
  inicio: iso.nullable().optional(),
  fim: iso.nullable().optional(),
});

const execucaoSchema = z.object({
  tipo: z.enum(TIPOS).default('MONTE'),
  inicio: iso,
  fim: iso.nullable().optional(),
  almocoMin: z.number().int().min(0).max(24 * 60).default(0),
  operadores: z.array(z.string().max(200)).max(50).default([]),
  // Qualquer galpão do cadastro (G1–G4, Doca, galpões novos).
  galpao: z.string().trim().min(1).max(40).nullable().optional(),
  observacao: z.string().trim().max(500).nullable().optional(),
  // Vazio só enquanto a execução está em aberto (Start em lote: equipe e caçambas entram depois).
  processos: z.array(processoSchema).max(200),
});

type Execucao = z.infer<typeof execucaoSchema>;

/**
 * Monte só finaliza com evidência (pedido do Renan, dez/2026): pelo menos 1 foto ou 1 vídeo
 * da execução (evidências gravadas com rua = "MU-<id>"). Para valer também na Umidade,
 * basta incluir 'UMIDADE' aqui.
 */
const EXIGE_EVIDENCIA_PARA_FINALIZAR: readonly string[] = ['MONTE'];
export const MSG_SEM_EVIDENCIA = 'Para finalizar o Monte, tire pelo menos 1 foto ou grave 1 vídeo da execução.';
async function semEvidencia(tipo: string, execucaoId: string | null): Promise<boolean> {
  if (!EXIGE_EVIDENCIA_PARA_FINALIZAR.includes(tipo)) return false;
  if (!execucaoId) return true;
  return (await prisma.evidenciaOperacional.count({ where: { rua: `MU-${execucaoId}` } })) === 0;
}

function validarHorarios(e: Execucao): string | null {
  const ini = new Date(e.inicio).getTime();
  const agora = Date.now() + 5 * 60_000;
  if (ini > agora) return 'Não é possível lançar horários no futuro.';
  if (e.fim && e.processos.length === 0) return 'Adicione pelo menos um processo (caçamba) antes de finalizar.';
  if (e.fim) {
    const fim = new Date(e.fim).getTime();
    if (!(fim > ini)) return 'O fim precisa ser depois do início.';
    if (fim > agora) return 'Não é possível lançar horários no futuro.';
    if (e.almocoMin * 60_000 >= fim - ini) return 'O almoço não pode ser maior que o tempo da execução.';
  }
  for (const [i, p] of e.processos.entries()) {
    if (!p.inicio) continue;
    const pi = new Date(p.inicio).getTime();
    const nome = `Processo ${i + 1}${p.numeroProcesso ? ` (#${p.numeroProcesso})` : ''}`;
    if (pi > agora) return `${nome}: o início não pode ser no futuro.`;
    if (p.fim) {
      const pf = new Date(p.fim).getTime();
      if (!(pf > pi)) return `${nome}: o fim precisa ser depois do início.`;
      if (pf > agora) return `${nome}: o fim não pode ser no futuro.`;
    }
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
    // Horário próprio do processo, se lançado; senão o da execução.
    inicio: p.inicio ? new Date(p.inicio) : exec.inicio,
    fim: p.inicio ? (p.fim ? new Date(p.fim) : null) : exec.fim,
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
  // Lançada já com hora de fim = já finalizada, sem foto ainda: no Monte não pode.
  if (e.fim && await semEvidencia(e.tipo, null)) {
    res.status(400).json({ error: `${MSG_SEM_EVIDENCIA} Lance sem hora de fim, abra o Centro de Operação, tire a foto/vídeo e finalize lá.` }); return;
  }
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
  // Execução em aberto que está sendo finalizada pela correção: mesma regra da evidência.
  if (!atual.fim && e.fim && await semEvidencia(e.tipo, id)) { res.status(400).json({ error: MSG_SEM_EVIDENCIA }); return; }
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

const operacaoSchema = z.discriminatedUnion('acao', [
  // fim: só o Master escolhe a hora (processo esquecido aberto); demais finalizam agora.
  z.object({ acao: z.literal('finalizar'), fim: z.string().datetime().optional() }),
  z.object({ acao: z.literal('almoco'), almocoMin: z.number().int().min(0).max(24 * 60) }),
  z.object({ acao: z.literal('pausar'), motivo: z.string().trim().min(2).max(80) }),
  z.object({ acao: z.literal('retomar') }),
]);

type Parada = { motivo: string; inicio: string; fim: string | null };
const lerParadas = (v: unknown): Parada[] => (Array.isArray(v) ? (v as Parada[]).filter(p => p && typeof p.inicio === 'string') : []);
const fecharParadas = (l: Parada[], quando: Date) => l.map(p => (p.fim ? p : { ...p, fim: quando.toISOString() }));

/** Operação do dia (como na rua: finalizar e lançar almoço são livres enquanto a execução está aberta). */
router.post('/execucoes/:id/operacao', seguro(async (req, res) => {
  const id = String(req.params.id);
  const op = operacaoSchema.parse(req.body);
  const atual = await prisma.execucaoMonteUmidade.findUnique({ where: { id } });
  if (!atual) { res.status(404).json({ error: 'Execução não encontrada.' }); return; }
  if (atual.fim && req.authUser?.perfil !== 'Master') {
    res.status(403).json({ error: 'Execução já finalizada: a correção vai como pedido para o Master aprovar.' }); return;
  }
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  const data: { fim?: Date; almocoMin?: number } = {};
  const paradas = lerParadas(atual.paradas);
  let novasParadas: Parada[] | null = null;
  if (op.acao === 'pausar' || op.acao === 'retomar') {
    if (atual.fim) { res.status(409).json({ error: 'Esta execução já foi finalizada.' }); return; }
    const agora = new Date();
    if (op.acao === 'pausar') {
      if (paradas.some(p => !p.fim)) { res.status(409).json({ error: 'A equipe já está parada. Use "Retomar Operação".' }); return; }
      novasParadas = [...paradas, { motivo: op.motivo, inicio: agora.toISOString(), fim: null }];
    } else {
      novasParadas = fecharParadas(paradas, agora);
    }
  } else if (op.acao === 'finalizar') {
    if (atual.fim) { res.status(409).json({ error: 'Esta execução já foi finalizada.' }); return; }
    const qtd = await prisma.monteUmidade.count({ where: { execucaoId: id } });
    if (!qtd) { res.status(400).json({ error: 'Adicione pelo menos um processo (caçamba) antes de finalizar.' }); return; }
    if (await semEvidencia(atual.tipo, id)) { res.status(400).json({ error: MSG_SEM_EVIDENCIA }); return; }
    if (op.fim && req.authUser?.perfil !== 'Master') { res.status(403).json({ error: 'Só o Master escolhe a hora de fim.' }); return; }
    data.fim = op.fim ? new Date(op.fim) : new Date();
    if (data.fim.getTime() > Date.now() + 60_000) { res.status(400).json({ error: 'A hora de fim não pode ser no futuro.' }); return; }
    if (data.fim <= atual.inicio) { res.status(400).json({ error: 'A hora de fim precisa ser depois do início da execução.' }); return; }
    if (paradas.some(p => !p.fim)) novasParadas = fecharParadas(paradas, data.fim);
    if ((atual.almocoMin ?? 0) * 60_000 >= data.fim.getTime() - atual.inicio.getTime()) {
      res.status(400).json({ error: 'O almoço é maior que o tempo da execução. Ajuste o almoço antes de finalizar.' }); return;
    }
  } else {
    const fimRef = atual.fim ?? new Date();
    if (op.almocoMin * 60_000 >= fimRef.getTime() - atual.inicio.getTime()) {
      res.status(400).json({ error: 'O almoço não pode ser maior que o tempo da execução.' }); return;
    }
    data.almocoMin = op.almocoMin;
  }
  const salva = await prisma.$transaction(async tx => {
    const e = await tx.execucaoMonteUmidade.update({
      where: { id }, data: { ...data, ...(novasParadas ? { paradas: novasParadas } : {}), atualizadoPor: autor }, include: comProcessos,
    });
    if (Object.keys(data).length) {
      const { fim, ...resto } = data;
      if (Object.keys(resto).length) await tx.monteUmidade.updateMany({ where: { execucaoId: id }, data: { ...resto, atualizadoPor: autor } });
      // Finalizar: só os processos que seguem o horário da execução recebem a hora final.
      // Processo com horário próprio fica como está (a hora final dele é lançada no próprio processo).
      if (fim) {
        await tx.monteUmidade.updateMany({ where: { execucaoId: id, inicio: atual.inicio, fim: atual.fim }, data: { fim, atualizadoPor: autor } });
      }
    }
    return e;
  });
  await prisma.auditLog.create({
    data: { entidade: ENTIDADE, entidadeId: id, acao: op.acao.toUpperCase(), autor, payload: JSON.stringify({ antes: atual, depois: { ...data, paradas: novasParadas ?? undefined } }) },
  });
  res.json(salva);
}));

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
