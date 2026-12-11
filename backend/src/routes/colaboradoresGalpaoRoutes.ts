/**
 * Aba "Colaboradores" (dez/2026): quantas pessoas há hoje em cada galpão e transferência
 * entre galpões sem perder a hora homem.
 *
 *   GET  /api/operations/colaboradores-galpao/hoje?data=AAAA-MM-DD
 *        → { data, agora, jornada, galpoes, pessoas[] } (ver lib/colaboradoresDia.ts)
 *   POST /api/operations/colaboradores-galpao/transferir { nomes[], destino }
 *        → para a hora de cada pessoa onde ela estiver (rua/manual: entrada fecha como TRANSFERIDO;
 *          presença em outro galpão: fecha) e abre a presença no galpão de destino NO MESMO
 *          INSTANTE — a hora continua rodando, sem buraco.
 *   POST /api/operations/colaboradores-galpao/parar { nomes[], motivo }
 *        → para a presença no galpão (almoço, fim de expediente…). Só presença: na rua usa o Centro.
 *
 *   GET  /api/operations/colaboradores-galpao/equipe-start         → { [startId]: nomes[] } (ruas com Start, sem processo ainda)
 *   PUT  /api/operations/colaboradores-galpao/equipe-start/:startId { nomes[] }
 *        → "Montar equipe": guarda quem vai trabalhar na rua com Start. Quando o processo é aberto
 *          nessa rua, cada um entra contando desde o Start. Fica no AuditLog (EQUIPE_START), sem
 *          mudar o banco; o último registro de cada start vale.
 *
 * Operação do dia: livre para todos os perfis (como iniciar/pausar na rua). Tudo vai para o AuditLog.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { chaveColaborador } from '../lib/colaborador.js';
import {
  JORNADA, JORNADA_MIN, hojeBrasilia, limitesDoDia, nomeSemFuncao, resumirDia, type Trecho,
} from '../lib/colaboradoresDia.js';

const router = Router();
const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const autor = (req: Request) => req.authUser?.usuario ?? 'SISTEMA';

type Parada = { motivo?: string; inicio?: string; fim?: string | null };

/** Ids dos processos lançados pelo Manual (para separar Rua de Manual). */
async function idsManuais(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const logs = await prisma.auditLog.findMany({
    where: { acao: 'LANCAMENTO_MANUAL', entidadeId: { in: ids } }, select: { entidadeId: true },
  });
  return new Set(logs.map(l => l.entidadeId));
}

async function galpoesCadastrados(): Promise<string[]> {
  const l = await prisma.galpao.findMany({ where: { ativo: true }, orderBy: { createdAt: 'asc' }, select: { nome: true } });
  return l.length ? l.map(g => g.nome) : ['G1', 'G2', 'G3', 'G4'];
}

/**
 * Quem trabalhou nos últimos 7 dias (e ainda não apareceu hoje), com o último galpão onde esteve:
 * vira sugestão no "Adicionar colaborador" logo cedo, antes de alguém ser lançado no dia.
 */
async function recentesPorGalpao(inicioHoje: Date, jaHoje: Set<string>) {
  const desde = new Date(inicioHoje.getTime() - 7 * 24 * 3600_000);
  const periodo = { inicio: { gte: desde, lt: inicioHoje } };
  const [sessoes, execucoes, presencas] = await Promise.all([
    prisma.sessaoOperador.findMany({ where: periodo, select: { colaboradorNome: true, inicio: true, processo: { select: { galpao: true } } } }),
    prisma.execucaoMonteUmidade.findMany({ where: periodo, select: { operadores: true, inicio: true, galpao: true } }),
    prisma.presencaGalpao.findMany({ where: periodo, select: { colaborador: true, inicio: true, galpao: true } }),
  ]);
  const ultimo = new Map<string, { nome: string; galpao: string; em: number }>();
  const ver = (nome: string, galpao: string | null, em: Date) => {
    const k = chaveColaborador(nome);
    if (!k || !galpao || jaHoje.has(k)) return;
    const atual = ultimo.get(k);
    if (!atual || em.getTime() > atual.em) ultimo.set(k, { nome: nomeSemFuncao(nome), galpao, em: em.getTime() });
  };
  for (const s of sessoes) ver(s.colaboradorNome, s.processo.galpao, s.inicio);
  for (const e of execucoes) for (const n of e.operadores) ver(n, e.galpao, e.inicio);
  for (const p of presencas) ver(p.colaborador, p.galpao, p.inicio);
  return [...ultimo.entries()]
    .map(([chave, v]) => ({ chave, nome: v.nome, galpao: v.galpao }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

router.get('/hoje', seguro(async (req, res) => {
  const agora = new Date();
  const data = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.data ?? '')) ? String(req.query.data) : hojeBrasilia(agora);
  const dia = limitesDoDia(data);
  // Trechos que encostam no dia (abertos de dias anteriores também: rua que dura vários dias).
  const noDia = { inicio: { lt: dia.fim }, OR: [{ fim: null }, { fim: { gt: dia.inicio } }] };

  const [sessoes, execucoes, presencas, galpoes] = await Promise.all([
    prisma.sessaoOperador.findMany({
      where: noDia,
      select: {
        id: true, colaboradorNome: true, inicio: true, fim: true, descontoAlmocoMin: true, status: true, motivoParada: true,
        processo: { select: { id: true, rua: true, numeroProcesso: true, galpao: true } },
      },
    }),
    prisma.execucaoMonteUmidade.findMany({ where: noDia }),
    prisma.presencaGalpao.findMany({ where: { inicio: { lt: dia.fim }, OR: [{ fim: null }, { fim: { gt: dia.inicio } }] } }),
    galpoesCadastrados(),
  ]);
  const manuais = await idsManuais([...new Set(sessoes.map(s => s.processo.id))]);

  const trechos: Trecho[] = [];
  for (const s of sessoes) {
    const manual = manuais.has(s.processo.id);
    trechos.push({
      nome: s.colaboradorNome, galpao: s.processo.galpao, inicio: s.inicio, fim: s.fim,
      descontoMin: s.descontoAlmocoMin, tipo: manual ? 'MANUAL' : 'RUA',
      onde: `${manual ? 'Manual' : `Rua ${s.processo.rua}`} • ${s.processo.numeroProcesso ? `nº ${s.processo.numeroProcesso}` : "falta nº do processo"}`,
      status: s.status, motivo: s.motivoParada,
      ref: { tipo: 'SESSAO', id: s.id, processoId: s.processo.id, rua: s.processo.rua },
    });
  }
  for (const e of execucoes) {
    const paradas = (Array.isArray(e.paradas) ? (e.paradas as Parada[]) : []).filter(p => p && typeof p.inicio === 'string');
    const paradaAberta = paradas.find(p => !p.fim);
    const descontoParadas = paradas.reduce((t, p) => (p.fim ? t + Math.max(0, (new Date(p.fim).getTime() - new Date(p.inicio!).getTime()) / 60_000) : t), 0);
    for (const nome of e.operadores) {
      trechos.push({
        nome, galpao: e.galpao, inicio: e.inicio, fim: e.fim, descontoMin: e.almocoMin + Math.round(descontoParadas),
        tipo: e.tipo === 'UMIDADE' ? 'UMIDADE' : 'MONTE', onde: e.tipo === 'UMIDADE' ? 'Umidade' : 'Monte',
        status: paradaAberta && !e.fim ? 'PARADA' : undefined,
        motivo: paradaAberta && !e.fim ? paradaAberta.motivo ?? 'Parada' : e.fim ? 'Fim da execução' : null,
        ref: { tipo: 'EXECUCAO', id: e.id },
      });
    }
  }
  for (const p of presencas) {
    trechos.push({
      nome: p.colaborador, galpao: p.galpao, inicio: p.inicio, fim: p.fim, descontoMin: 0, tipo: 'GALPAO',
      onde: 'No galpão (sem processo)', motivo: p.motivoFim, presencaId: p.id,
      ref: { tipo: 'PRESENCA', id: p.id },
    });
  }

  await trechosDasEquipesStart(trechos, data);
  const pessoas = resumirDia(trechos, data, agora);
  const recentes = await recentesPorGalpao(dia.inicio, new Set(pessoas.map(p => p.chave)));
  // Galpões que aparecem nos dados e ainda não estão no cadastro (ex.: processo antigo).
  const todos = [...galpoes];
  for (const p of pessoas) if (!todos.includes(p.galpao)) todos.push(p.galpao);
  res.json({ data, agora: agora.toISOString(), jornada: { ...JORNADA, minutos: JORNADA_MIN }, galpoes: todos, pessoas, recentes });
}));

const nomesSchema = z.array(z.string().transform(s => s.replace(/\s+/g, ' ').trim()).pipe(z.string().min(2).max(200))).min(1).max(100);

const transferirSchema = z.object({
  nomes: nomesSchema,
  destino: z.string().trim().min(1).max(40),
});

router.post('/transferir', seguro(async (req, res) => {
  const { nomes, destino } = transferirSchema.parse(req.body);
  const galpoes = await galpoesCadastrados();
  const galpao = galpoes.find(g => g.toLowerCase() === destino.toLowerCase());
  if (!galpao) { res.status(400).json({ error: `Galpão "${destino}" não está cadastrado.` }); return; }
  const agora = new Date();
  const quem = autor(req);
  const chaves = new Map(nomes.map(n => [chaveColaborador(n), nomeSemFuncao(n)]));

  // Onde cada pessoa está com a hora rodando agora.
  const [sessoesAbertas, presencasAbertas] = await Promise.all([
    prisma.sessaoOperador.findMany({
      where: { fim: null, status: 'ATIVO' },
      select: { id: true, colaboradorNome: true, processo: { select: { rua: true, galpao: true } } },
    }),
    prisma.presencaGalpao.findMany({ where: { fim: null } }),
  ]);
  const sessoes = sessoesAbertas.filter(s => chaves.has(chaveColaborador(s.colaboradorNome)));
  const presencas = presencasAbertas.filter(p => chaves.has(chaveColaborador(p.colaborador)));
  const origemDe = (k: string) => {
    const s = sessoes.find(x => chaveColaborador(x.colaboradorNome) === k);
    if (s) return `Transferido da Rua ${s.processo.rua}${s.processo.galpao ? ` (${s.processo.galpao})` : ''}`;
    const p = presencas.find(x => chaveColaborador(x.colaborador) === k);
    return p ? `Transferido do ${p.galpao}` : 'Entrada no galpão';
  };

  const criadas = await prisma.$transaction(async tx => {
    for (const s of sessoes) {
      await tx.sessaoOperador.update({
        where: { id: s.id }, data: { fim: agora, status: 'TRANSFERIDO', motivoParada: `Transferido para ${galpao}` },
      });
    }
    for (const p of presencas) {
      await tx.presencaGalpao.update({ where: { id: p.id }, data: { fim: agora, motivoFim: `Transferido para ${galpao}` } });
    }
    const novas = [];
    for (const [k, nome] of chaves) {
      novas.push(await tx.presencaGalpao.create({
        data: { colaborador: nome, galpao, inicio: agora, origem: origemDe(k), criadoPor: quem },
      }));
    }
    await tx.auditLog.create({
      data: {
        entidade: 'PresencaGalpao', entidadeId: novas[0]?.id ?? 'lote', acao: 'TRANSFERENCIA_GALPAO', autor: quem,
        payload: JSON.stringify({ destino: galpao, nomes: [...chaves.values()], sessoesFechadas: sessoes.map(s => s.id), presencasFechadas: presencas.map(p => p.id) }),
      },
    });
    return novas;
  });
  res.status(201).json({ ok: true, galpao, inicio: agora.toISOString(), presencas: criadas.length, sessoesFechadas: sessoes.length });
}));

const pararSchema = z.object({ nomes: nomesSchema, motivo: z.string().trim().min(2).max(80) });

router.post('/parar', seguro(async (req, res) => {
  const { nomes, motivo } = pararSchema.parse(req.body);
  const chaves = new Set(nomes.map(chaveColaborador));
  const abertas = (await prisma.presencaGalpao.findMany({ where: { fim: null } })).filter(p => chaves.has(chaveColaborador(p.colaborador)));
  if (!abertas.length) { res.status(409).json({ error: 'Ninguém com hora rodando no galpão (sem processo) para parar.' }); return; }
  const agora = new Date();
  await prisma.$transaction([
    ...abertas.map(p => prisma.presencaGalpao.update({ where: { id: p.id }, data: { fim: agora, motivoFim: motivo } })),
    prisma.auditLog.create({
      data: { entidade: 'PresencaGalpao', entidadeId: abertas[0].id, acao: 'PARAR_PRESENCA', autor: autor(req), payload: JSON.stringify({ motivo, ids: abertas.map(p => p.id) }) },
    }),
  ]);
  res.json({ ok: true, paradas: abertas.length });
}));

const ACAO_EQUIPE_START = 'EQUIPE_START';

router.get('/equipe-start', seguro(async (req, res) => {
  // ?id=<startId>: a equipe daquele start, mesmo já ligado ao processo (o app lê logo depois de abrir o processo).
  const so = typeof req.query.id === 'string' ? req.query.id.slice(0, 100) : null;
  const abertos = so ? [{ id: so }] : await prisma.ruaStart.findMany({ where: { status: 'ABERTO' }, select: { id: true } });
  res.json(await equipesDosStarts(abertos.map(a => a.id)));
}));

/** Última equipe guardada (AuditLog EQUIPE_START) de cada start. */
async function equipesDosStarts(ids: string[]): Promise<Record<string, string[]>> {
  if (!ids.length) return {};
  const logs = await prisma.auditLog.findMany({
    where: { entidade: 'RuaStart', acao: ACAO_EQUIPE_START, entidadeId: { in: ids } },
    orderBy: { createdAt: 'asc' }, select: { entidadeId: true, payload: true },
  });
  const equipes: Record<string, string[]> = {};
  for (const l of logs) {
    try {
      const nomes = (JSON.parse(l.payload) as { nomes?: unknown }).nomes;
      if (Array.isArray(nomes)) equipes[l.entidadeId] = nomes.filter((n): n is string => typeof n === 'string');
    } catch { /* registro antigo ilegível: ignora */ }
  }
  for (const k of Object.keys(equipes)) if (!equipes[k].length) delete equipes[k];
  return equipes;
}

/**
 * Quem já está na equipe de uma rua com Start de hoje (sem processo ainda) aparece NA RUA, não
 * "no galpão": é o fluxo do apontador (Start → galpão → rua → colaboradores; nº/caçamba depois).
 *  - Veio transferido (presença aberta segurando a hora): a presença passa a mostrar a rua.
 *  - Não estava em lugar nenhum depois do Start: conta desde o Start (como vai contar quando o
 *    processo abrir), sem pagar a mesma hora duas vezes.
 */
async function trechosDasEquipesStart(trechos: Trecho[], data: string) {
  const dia = limitesDoDia(data);
  const starts = await prisma.ruaStart.findMany({
    where: { status: 'ABERTO', iniciadoEm: { gte: dia.inicio, lt: dia.fim } },
    select: { id: true, rua: true, galpao: true, iniciadoEm: true },
  });
  const equipes = await equipesDosStarts(starts.map(s => s.id));
  for (const s of starts) {
    const hh = s.iniciadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
    const onde = `Rua ${s.rua} • Start ${hh} (falta nº do processo)`;
    for (const nome of equipes[s.id] ?? []) {
      const k = chaveColaborador(nome);
      const meus = trechos.filter(t => chaveColaborador(t.nome) === k);
      // Levado para esta rua pelo "Mandar para outra rua": presença aberta no galpão da rua, depois do Start
      // (rua livre: o Start nasce segundos depois da transferência).
      const presenca = meus.find(t => t.tipo === 'GALPAO' && !t.fim && t.galpao === s.galpao && t.inicio.getTime() >= s.iniciadoEm.getTime() - 120_000);
      if (presenca) { presenca.onde = onde; continue; }
      const ocupado = meus.some(t => !t.fim || t.fim.getTime() > s.iniciadoEm.getTime());
      if (ocupado) continue;
      trechos.push({ nome, galpao: s.galpao, inicio: s.iniciadoEm, fim: null, descontoMin: 0, tipo: 'RUA', onde, status: 'ATIVO' });
    }
  }
}

const equipeStartSchema = z.object({
  nomes: z.array(z.string().transform(s => s.replace(/\s+/g, ' ').trim()).pipe(z.string().min(2).max(200))).max(60),
});

router.put('/equipe-start/:startId', seguro(async (req, res) => {
  const startId = z.string().min(1).max(100).parse(req.params.startId);
  const { nomes } = equipeStartSchema.parse(req.body);
  const start = await prisma.ruaStart.findUnique({ where: { id: startId } });
  if (!start) { res.status(404).json({ error: 'Start não encontrado.' }); return; }
  if (start.status !== 'ABERTO') {
    res.status(409).json({ error: `A rua ${start.rua} já tem processo aberto: adicione pelo Centro de Operação.` }); return;
  }
  // Sem repetir a mesma pessoa (grafia/função diferente).
  const vistos = new Set<string>();
  const unicos = nomes.filter(n => { const k = chaveColaborador(n); if (vistos.has(k)) return false; vistos.add(k); return true; });
  await prisma.auditLog.create({
    data: { entidade: 'RuaStart', entidadeId: startId, acao: ACAO_EQUIPE_START, autor: autor(req), payload: JSON.stringify({ rua: start.rua, nomes: unicos }) },
  });
  res.json({ ok: true, nomes: unicos });
}));

export default router;
