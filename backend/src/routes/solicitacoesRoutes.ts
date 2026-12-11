/**
 * Pedidos de correção (decisão do Renan, dez/2026): quem não é Master pode corrigir ou excluir
 * um processo (e editar/excluir execução do Monte & Umidade), mas a mudança só vale quando o
 * Master aprova. O Master vê o "antes" e o "depois" e aprova ou recusa.
 *
 *   POST /api/operations/solicitacoes                 → cria um pedido (qualquer perfil)
 *   GET  /api/operations/solicitacoes?status=          → Master: todos; demais: só os seus
 *   POST /api/operations/solicitacoes/:id/aprovar      → Master aplica a mudança
 *   POST /api/operations/solicitacoes/:id/recusar      → Master recusa {observacao?}
 *
 * Ao aprovar, a mudança passa pelas MESMAS funções da correção do Master (mesmas
 * validações, AuditLog e lápides), com o autor "master (pedido de fulano)".
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { executarCorrecao } from './processosAdminRoutes.js';
import { mensagemDuplicado, processoComMesmoNumero } from '../lib/numeroProcesso.js';
import { editarExecucao, excluirExecucao } from './monteUmidadeRoutes.js';
import { TIPOS_PRESENCA, aplicarPresenca, ehTipoPresenca, fotografarPresenca, validarPresenca } from '../lib/presencaCorrecao.js';

const router = Router();
const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

// PRESENCA_*: presença no galpão sem processo (aba Colaboradores) — ver lib/presencaCorrecao.ts.
const TIPOS = ['PROCESSO_CORRIGIR', 'PROCESSO_EXCLUIR', 'MU_EDITAR', 'MU_EXCLUIR', ...TIPOS_PRESENCA] as const;
type Tipo = (typeof TIPOS)[number];

const criarSchema = z.object({
  tipo: z.enum(TIPOS),
  alvoId: z.string().min(1).max(100),
  motivo: z.string().trim().min(5, 'Escreva o motivo (mín. 5 letras).').max(300),
  depois: z.unknown().optional(),
});

/** O que o "Corrigir processo" da rua manda. */
const correcaoProcessoSchema = z.object({
  processo: z.record(z.unknown()).default({}),
  sessoes: z.array(z.object({ id: z.string().min(1), patch: z.record(z.unknown()) })).default([]),
  excluir: z.array(z.string().min(1)).default([]),
  novas: z.array(z.object({
    operador_nome: z.string(), data_hora_inicio: z.string(), data_hora_fim: z.string().nullable(),
    desconto_almoco_min: z.number().default(0), motivo_parada: z.string().optional(),
  })).default([]),
});

const ehMaster = (req: Request) => req.authUser?.perfil === 'Master';
/**
 * Correção de quem não é Master precisa da aprovação do Master? (regra do Renan, PR 29).
 * Para liberar a correção direta para todos: variável CORRECAO_SEM_APROVACAO=1 no Render.
 */
export const CORRECAO_PEDE_APROVACAO = process.env.CORRECAO_SEM_APROVACAO !== '1';
const usuario = (req: Request) => req.authUser?.usuario ?? 'SISTEMA';
const json = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));

async function fotografarAntes(tipo: Tipo, alvoId: string): Promise<{ antes: unknown; resumo: string }> {
  if (ehTipoPresenca(tipo)) return fotografarPresenca(alvoId);
  if (tipo.startsWith('PROCESSO')) {
    const p = await prisma.processoOperacional.findUnique({ where: { id: alvoId }, include: { sessoes: { orderBy: { inicio: 'asc' } } } });
    if (!p) return { antes: null, resumo: `Processo (ainda não sincronizado)` };
    return {
      antes: {
        numero_processo: p.numeroProcesso, cacamba: p.cacamba, cliente_id: p.cliente, material: p.material, peso_kg: p.pesoKg,
        rua: p.rua, molhado: p.molhado, galpao: p.galpao, status: p.status, criado_em: p.criadoEm.toISOString(),
        sessoes: p.sessoes.map(s => ({
          id: s.id, operador_nome: s.colaboradorNome, data_hora_inicio: s.inicio.toISOString(),
          data_hora_fim: s.fim?.toISOString() ?? null, desconto_almoco_min: s.descontoAlmocoMin, motivo_parada: s.motivoParada,
        })),
      },
      resumo: `Processo #${p.numeroProcesso} • Rua ${p.rua}`,
    };
  }
  const e = await prisma.execucaoMonteUmidade.findUnique({ where: { id: alvoId }, include: { processos: true } });
  if (!e) return { antes: null, resumo: 'Execução do Monte & Umidade' };
  const dia = e.inicio.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  return { antes: e, resumo: `${e.tipo === 'UMIDADE' ? 'Umidade' : 'Monte'} • execução de ${dia} (${e.processos.length} processo(s))` };
}

router.post('/', seguro(async (req, res) => {
  const input = criarSchema.parse(req.body);
  let depois: unknown = input.depois ?? null;
  if (input.tipo === 'PROCESSO_CORRIGIR') {
    const pedido = correcaoProcessoSchema.parse(input.depois ?? {});
    depois = pedido;
    // Nº do processo não pode repetir: avisa já, sem esperar o Master.
    const novoNumero = pedido.processo.numero_processo;
    if (typeof novoNumero === 'string' && novoNumero.trim()) {
      const repetido = await processoComMesmoNumero(novoNumero, input.alvoId);
      if (repetido) { res.status(409).json({ error: mensagemDuplicado(repetido) }); return; }
    }
  }
  if (input.tipo === 'MU_EDITAR' && (depois === null || typeof depois !== 'object')) {
    res.status(400).json({ error: 'Informe os dados corrigidos da execução.' }); return;
  }
  if (ehTipoPresenca(input.tipo)) {
    const erro = await validarPresenca(input.tipo, input.alvoId, depois);
    if (erro) { res.status(409).json({ error: erro }); return; }
  }
  const { antes, resumo } = await fotografarAntes(input.tipo, input.alvoId);
  const criada = await prisma.solicitacaoCorrecao.create({
    data: {
      tipo: input.tipo, alvoId: input.alvoId, resumo, antes: json(antes), depois: json(depois), motivo: input.motivo,
      solicitadoPor: usuario(req), solicitadoPerfil: req.authUser?.perfil ?? '',
    },
  });
  // Master (ou todos, se a aprovação for desligada): vale na hora, e fica no histórico.
  if (ehMaster(req) || !CORRECAO_PEDE_APROVACAO) {
    const r = await aplicarPedido(criada, usuario(req));
    res.status(r.erros.length ? 409 : 201).json({ id: criada.id, ...r, ...(r.erros.length ? { error: r.erros.join(' | ') } : {}) });
    return;
  }
  res.status(201).json({ id: criada.id, status: criada.status });
}));

router.get('/', seguro(async (req, res) => {
  const status = z.enum(['PENDENTE', 'DECIDIDAS', 'TODAS']).optional().parse(req.query.status) ?? 'PENDENTE';
  const lista = await prisma.solicitacaoCorrecao.findMany({
    where: {
      ...(ehMaster(req) ? {} : { solicitadoPor: usuario(req) }),
      ...(status === 'PENDENTE' ? { status: 'PENDENTE' } : status === 'DECIDIDAS' ? { status: { not: 'PENDENTE' } } : {}),
    },
    orderBy: { createdAt: status === 'PENDENTE' ? 'asc' : 'desc' },
    take: 100,
  });
  res.json(lista.map(s => ({ ...s, antes: JSON.parse(s.antes), depois: JSON.parse(s.depois) })));
}));

/** Aplica um pedido PROCESSO_CORRIGIR passo a passo; devolve os erros de cada passo. */
async function aplicarCorrecaoProcesso(alvoId: string, pedido: z.infer<typeof correcaoProcessoSchema>, motivo: string, autor: string) {
  const erros: string[] = [];
  const passo = async (rotulo: string, f: () => Promise<{ status: number; corpo: unknown }>) => {
    try {
      const r = await f();
      if (r.status >= 400) erros.push(`${rotulo}: ${(r.corpo as { error?: string } | null)?.error ?? `HTTP ${r.status}`}`);
    } catch (e) {
      erros.push(`${rotulo}: ${e instanceof z.ZodError ? e.issues.map(i => i.message).join('; ') : e instanceof Error ? e.message : 'falha'}`);
    }
  };
  const p = pedido.processo;
  const campos: Record<string, unknown> = { motivo };
  for (const k of ['numero_processo', 'cacamba', 'cliente_id', 'material', 'rua', 'molhado', 'criado_em'] as const) {
    if (p[k] !== undefined && p[k] !== null && p[k] !== '') campos[k] = p[k];
  }
  if (typeof p.peso_kg === 'number' && p.peso_kg > 0) campos.peso_kg = p.peso_kg;
  if (typeof p.galpao === 'string' && p.galpao.trim().length > 0 && p.galpao.length <= 40) campos.galpao = p.galpao;
  if (Object.keys(campos).length > 1) {
    await passo('Dados do processo', () => executarCorrecao('patchProcesso', { params: { id: alvoId }, body: campos, autor }));
  }
  for (const s of pedido.sessoes) {
    const x = s.patch;
    const corpo: Record<string, unknown> = { motivo };
    if (typeof x.operador_nome === 'string') corpo.colaborador = x.operador_nome;
    if (typeof x.data_hora_inicio === 'string') corpo.inicio = x.data_hora_inicio;
    if (x.data_hora_fim !== undefined) corpo.fim = x.data_hora_fim;
    if (typeof x.desconto_almoco_min === 'number') corpo.desconto_almoco_min = x.desconto_almoco_min;
    if (x.motivo_parada !== undefined) corpo.motivo_parada = x.motivo_parada ?? null;
    if (Object.keys(corpo).length > 1) {
      await passo(`Colaborador ${String(x.operador_nome ?? s.id)}`, () => executarCorrecao('patchSessao', { params: { id: s.id }, body: corpo, autor }));
    }
  }
  for (const id of pedido.excluir) {
    await passo('Excluir colaborador', () => executarCorrecao('excluirSessao', { params: { id }, query: { motivo }, autor }));
  }
  for (const n of pedido.novas) {
    await passo(`Incluir ${n.operador_nome}`, () => executarCorrecao('incluirSessao', {
      params: { id: alvoId }, autor,
      body: { motivo, colaborador: n.operador_nome, inicio: n.data_hora_inicio, fim: n.data_hora_fim, desconto_almoco_min: n.desconto_almoco_min, motivo_parada: n.motivo_parada || null },
    }));
  }
  return erros;
}

/** Roda um handler do Monte & Umidade como Master. */
function executarMU(handler: (req: Request, res: Response) => Promise<void>, id: string, body: unknown, autor: string) {
  return new Promise<{ status: number; corpo: unknown }>((resolve, reject) => {
    let status = 200;
    const res = {
      status(n: number) { status = n; return res; },
      json(corpo: unknown) { resolve({ status, corpo }); return res; },
      end() { resolve({ status, corpo: null }); return res; },
    } as unknown as Response;
    const req = { params: { id }, query: {}, body, authUser: { usuario: autor, perfil: 'Master' } } as unknown as Request;
    handler(req, res).catch(reject);
  });
}

type ProcMU = {
  id?: string; cliente: string; numeroProcesso: string; cacamba: string; material: string; pesoKg: number; rua?: string; condicao?: string;
  inicio?: string | null; fim?: string | null;
};
const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isoOuNull = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
/**
 * Horário próprio do processo (caçamba): só quando é diferente do da execução. No banco o
 * processo guarda sempre um horário (copiado da execução); no pedido vem só quando é próprio.
 */
const horarioProprio = (p: ProcMU, exec: Record<string, unknown>) => {
  const ini = isoOuNull(p.inicio);
  if (!ini) return null;
  const fim = isoOuNull(p.fim);
  return ini === isoOuNull(exec.inicio) && fim === isoOuNull(exec.fim) ? null : { inicio: ini, fim };
};
/** Processo sem id, com o horário só se for próprio (relativo à execução `exec`). */
const normProc = (exec: Record<string, unknown>) => (p: ProcMU) => {
  const h = horarioProprio(p, exec);
  return {
    cliente: p.cliente, numeroProcesso: p.numeroProcesso, cacamba: p.cacamba, material: p.material, pesoKg: Number(p.pesoKg) || 0,
    rua: p.rua ?? '', condicao: p.condicao ?? 'SECO', ...(h ? h : {}),
  };
};
const chaveDe = (exec: Record<string, unknown>) => (p: ProcMU) => JSON.stringify(normProc(exec)(p));

/**
 * Pedido MU_EDITAR traz a execução inteira. Se houver outro pedido aprovado antes (ex.: um
 * corrigiu a caçamba e outro tirou alguém da equipe), aplicar o corpo inteiro desfaria o
 * primeiro. Por isso só vale o que ESTE pedido mudou em relação ao "antes" dele; o resto
 * fica como está agora no banco.
 */
async function mesclarPedidoMU(alvoId: string, antesTxt: string, depois: Record<string, unknown>) {
  let antes: Record<string, unknown> | null = null;
  try { antes = JSON.parse(antesTxt); } catch { antes = null; }
  const atual = await prisma.execucaoMonteUmidade.findUnique({ where: { id: alvoId }, include: { processos: { orderBy: { ordem: 'asc' } } } });
  if (!antes || !atual) return depois;
  const atualJ = JSON.parse(JSON.stringify(atual)) as Record<string, unknown>;
  const r: Record<string, unknown> = { ...depois };
  for (const k of ['tipo', 'almocoMin', 'galpao', 'observacao'] as const) {
    if (igual(depois[k], antes[k])) r[k] = atualJ[k];
  }
  // Equipe: aplica sobre a equipe atual só quem este pedido tirou, trocou ou incluiu.
  const oAntes = (antes.operadores as string[]) ?? [];
  const oDepois = (depois.operadores as string[]) ?? [];
  const oAtual = (atualJ.operadores as string[]) ?? [];
  if (igual(oDepois, oAntes)) r.operadores = oAtual;
  else if (oDepois.length === oAntes.length) {
    const troca = new Map<string, string>();
    oAntes.forEach((o, i) => { if (o !== oDepois[i]) troca.set(o, oDepois[i]); });
    r.operadores = oAtual.map(o => troca.get(o) ?? o);
  } else {
    const tirados = new Set(oAntes.filter(o => !oDepois.includes(o)));
    const novos = oDepois.filter(o => !oAntes.includes(o) && !oAtual.includes(o));
    r.operadores = [...oAtual.filter(o => !tirados.has(o)), ...novos];
  }
  for (const k of ['inicio', 'fim'] as const) {
    if (isoOuNull(depois[k]) === isoOuNull(antes[k])) r[k] = isoOuNull(atualJ[k]);
  }
  const pAntes = ((antes.processos as ProcMU[]) ?? []).slice().sort((a, b) => ((a as { ordem?: number }).ordem ?? 0) - ((b as { ordem?: number }).ordem ?? 0));
  const pDepois = (depois.processos as ProcMU[]) ?? [];
  const pAtual = (atualJ.processos as ProcMU[]) ?? [];
  const kA = chaveDe(antes), kD = chaveDe(depois);
  // O processo que fica como está no banco: horário próprio relativo à execução que vai ser gravada.
  const daqui = (p: ProcMU) => {
    const h = horarioProprio(p, atualJ);
    return { ...normProc(atualJ)(p), ...(h ? h : {}) };
  };
  if (pAntes.length === pDepois.length) {
    // Mesmos processos: só troca os que este pedido mudou (achados pelo id no banco).
    const iguais = pDepois.every((p, i) => kD(p) === kA(pAntes[i]));
    if (iguais) r.processos = pAtual.map(daqui);
    else {
      const mudados = new Map<string, ProcMU>();
      pDepois.forEach((p, i) => { if (kD(p) !== kA(pAntes[i]) && pAntes[i].id) mudados.set(pAntes[i].id!, p); });
      r.processos = pAtual.map(p => (mudados.has(p.id ?? '') ? normProc(depois)(mudados.get(p.id ?? '')!) : daqui(p)));
    }
  } else if (pDepois.length < pAntes.length) {
    // Exclusão de processo: tira do estado atual só os que este pedido tirou.
    const restam = new Set(pDepois.map(kD));
    const tirados = new Set(pAntes.filter(p => !restam.has(kA(p))).map(p => p.id));
    r.processos = pAtual.filter(p => !tirados.has(p.id)).map(daqui);
  } else {
    // Inclusão: estado atual + os novos deste pedido.
    const tinha = new Set(pAntes.map(kA));
    r.processos = [...pAtual.map(daqui), ...pDepois.filter(p => !tinha.has(kD(p))).map(normProc(depois))];
  }
  return r;
}

/** Aplica um pedido (mesmas funções da correção do Master) e marca como APROVADA (ou ERRO). */
async function aplicarPedido(s: { id: string; tipo: string; alvoId: string; antes?: string; depois: string; motivo: string; solicitadoPor: string }, decisor: string) {
  const proprio = decisor === s.solicitadoPor;
  const autor = proprio ? decisor : `${decisor} (pedido de ${s.solicitadoPor})`;
  const motivo = (proprio ? s.motivo : `${s.motivo} — pedido de ${s.solicitadoPor}, aprovado por ${decisor}`).slice(0, 300);
  let erros: string[] = [];
  try {
    if (ehTipoPresenca(s.tipo)) {
      const r = await aplicarPresenca(s.tipo, s.alvoId, JSON.parse(s.depois), motivo, autor);
      if (r.status >= 400) erros.push((r.corpo as { error?: string }).error ?? `HTTP ${r.status}`);
    } else if (s.tipo === 'PROCESSO_CORRIGIR') {
      erros = await aplicarCorrecaoProcesso(s.alvoId, correcaoProcessoSchema.parse(JSON.parse(s.depois)), motivo, autor);
    } else {
      const r = s.tipo === 'PROCESSO_EXCLUIR'
        ? await executarCorrecao('excluirProcesso', { params: { id: s.alvoId }, query: { motivo }, autor })
        : s.tipo === 'MU_EDITAR'
          ? await executarMU(editarExecucao, s.alvoId, await mesclarPedidoMU(s.alvoId, s.antes ?? 'null', JSON.parse(s.depois)), autor)
          : await executarMU(excluirExecucao, s.alvoId, {}, autor);
      if (r.status >= 400) erros.push((r.corpo as { error?: string } | null)?.error ?? `HTTP ${r.status}`);
    }
  } catch (e) {
    erros.push(e instanceof z.ZodError ? e.issues.map(i => i.message).join('; ') : e instanceof Error ? e.message : 'Falha ao aplicar.');
  }
  const atualizada = await prisma.solicitacaoCorrecao.update({
    where: { id: s.id },
    data: {
      status: erros.length ? 'ERRO' : 'APROVADA', decididoPor: decisor, decididoEm: new Date(),
      observacao: erros.length ? `Aplicado com problemas: ${erros.join(' | ')}`.slice(0, 2000) : null,
    },
  });
  await prisma.auditLog.create({
    data: { entidade: 'SolicitacaoCorrecao', entidadeId: s.id, acao: erros.length ? 'APROVADA_COM_ERROS' : 'APROVADA', autor: decisor,
      payload: JSON.stringify({ tipo: s.tipo, alvoId: s.alvoId, solicitadoPor: s.solicitadoPor, erros }) },
  });
  return { status: atualizada.status, erros };
}

router.post('/:id/aprovar', seguro(async (req, res) => {
  if (!ehMaster(req)) { res.status(403).json({ error: 'Só o Master aprova correções.' }); return; }
  const id = z.string().min(1).parse(req.params.id);
  const s = await prisma.solicitacaoCorrecao.findUnique({ where: { id } });
  if (!s) { res.status(404).json({ error: 'Pedido não encontrado.' }); return; }
  if (s.status !== 'PENDENTE') { res.status(409).json({ error: 'Este pedido já foi decidido.' }); return; }
  res.json(await aplicarPedido(s, usuario(req)));
}));

router.post('/:id/recusar', seguro(async (req, res) => {
  if (!ehMaster(req)) { res.status(403).json({ error: 'Só o Master recusa correções.' }); return; }
  const id = z.string().min(1).parse(req.params.id);
  const { observacao } = z.object({ observacao: z.string().trim().max(500).optional() }).parse(req.body ?? {});
  const s = await prisma.solicitacaoCorrecao.findUnique({ where: { id } });
  if (!s) { res.status(404).json({ error: 'Pedido não encontrado.' }); return; }
  if (s.status !== 'PENDENTE') { res.status(409).json({ error: 'Este pedido já foi decidido.' }); return; }
  await prisma.$transaction([
    prisma.solicitacaoCorrecao.update({
      where: { id }, data: { status: 'RECUSADA', decididoPor: usuario(req), decididoEm: new Date(), observacao: observacao || null },
    }),
    prisma.auditLog.create({
      data: { entidade: 'SolicitacaoCorrecao', entidadeId: id, acao: 'RECUSADA', autor: usuario(req),
        payload: JSON.stringify({ tipo: s.tipo, alvoId: s.alvoId, solicitadoPor: s.solicitadoPor, observacao }) },
    }),
  ]);
  res.json({ status: 'RECUSADA' });
}));

export default router;
