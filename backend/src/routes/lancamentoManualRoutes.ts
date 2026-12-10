/**
 * Lançamento manual — rota isolada.
 *
 *   POST   /api/operations/lancamento-manual                 → lança o processo (finalizado, ou aberto na
 *                                                              rua quando alguém ainda está trabalhando)
 *   GET    /api/operations/lancamento-manual/rascunhos       → rascunhos das 5 posições
 *   PUT    /api/operations/lancamento-manual/rascunhos/:slot → salva o rascunho de uma posição
 *   DELETE /api/operations/lancamento-manual/rascunhos/:slot → limpa a posição
 *
 * Rascunhos ficam no servidor (não só no aparelho) para não se perderem e
 * aparecerem iguais em qualquer computador/tablet. Usam a tabela AuditLog
 * (entidade 'RascunhoManual', só a versão mais recente de cada posição) —
 * nenhuma tabela nova.
 *
 * Grava, de uma vez, um processo JÁ FINALIZADO com as sessões de cada colaborador
 * (início, paradas e fim informados à mão pelo apontador). Usa as tabelas que já
 * existem (ProcessoOperacional + SessaoOperador) — nenhuma mudança no banco.
 *
 * Fica dentro de /api/operations para que o apontador (perfil de campo) possa usar.
 * Registra no AuditLog quem lançou. O Master corrige/exclui pela tela de correção.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { RUAS_PRODUCAO } from '../lib/ruas.js';
import { chaveColaborador } from '../lib/colaborador.js';

const router = Router();

const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const iso = z.string().datetime();
const SLOTS = ['1', '2', '3', '4', '5'];
const ENT_RASCUNHO = 'RascunhoManual';

async function limparRascunho(slot: string, autor: string) {
  await prisma.$transaction([
    prisma.auditLog.deleteMany({ where: { entidade: ENT_RASCUNHO, entidadeId: slot } }),
    prisma.auditLog.create({
      data: { entidade: ENT_RASCUNHO, entidadeId: slot, acao: 'RASCUNHO_LIMPO', autor, payload: JSON.stringify({ limpoEm: new Date().toISOString() }) },
    }),
  ]);
}

const lancamentoSchema = z.object({
  processo: z.object({
    id: z.string().min(1).max(100),
    numero_processo: z.string().trim().min(1).max(100),
    cliente_id: z.string().trim().min(3).max(160),
    cacamba: z.string().trim().min(1).max(100),
    material: z.string().trim().min(1).max(100),
    peso_kg: z.number().positive().max(1_000_000),
    rua: z.enum(RUAS_PRODUCAO as [string, ...string[]]),
    molhado: z.boolean(),
    galpao: z.enum(['G1', 'G2', 'G3', 'G4']),
    criado_em: iso,
    /** null = alguém ainda está trabalhando: o processo fica aberto na rua (continua no Centro de Operação). */
    finalizado_em: iso.nullable(),
    status: z.enum(['FINALIZADO', 'EM_ANDAMENTO', 'PAUSADO']).optional(),
    tempo_execucao_ms: z.number().finite().nonnegative().optional(),
    execucao_iniciada_em: iso.nullable().optional(),
    pausado_em: iso.nullable().optional(),
  }),
  sessoes: z.array(z.object({
    id: z.string().min(1).max(100),
    operador_nome: z.string().trim().min(2).max(160),
    data_hora_inicio: iso,
    data_hora_fim: iso.nullable(),
    status: z.enum(['ATIVO', 'PAUSADO', 'FINALIZADO']),
    motivo_parada: z.string().max(240).nullable().optional(),
  })).min(1, 'Informe pelo menos um colaborador.').max(500),
  /** Fotos tiradas durante o rascunho (já enviadas sem processo) — ligadas a ele agora. */
  evidencias: z.array(z.string().min(1).max(100)).max(100).optional(),
  /** Posição manual a liberar após o lançamento. */
  slot: z.enum(SLOTS as [string, ...string[]]).optional(),
});

function funcaoPorNome(nome: string): string {
  if (/\bempilhadeirista\b/i.test(nome)) return 'Empilhadeirista';
  if (/\btratorista\b/i.test(nome)) return 'Tratorista';
  return 'Operador';
}

// ── Rascunhos ──
router.get('/rascunhos', seguro(async (_req, res) => {
  const linhas = await prisma.auditLog.findMany({
    where: { entidade: ENT_RASCUNHO, entidadeId: { in: SLOTS } },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  const porSlot: Record<string, unknown> = {};
  for (const l of linhas) {
    if (l.entidadeId in porSlot) continue;
    try {
      porSlot[l.entidadeId] = l.acao === 'RASCUNHO'
        ? { rascunho: JSON.parse(l.payload), salvoPor: l.autor, salvoEm: l.createdAt.toISOString() }
        : { limpoEm: l.createdAt.toISOString(), salvoPor: l.autor };
    } catch { /* linha corrompida: ignora */ }
  }
  res.json(porSlot);
}));

router.put('/rascunhos/:slot', seguro(async (req, res) => {
  const slot = z.enum(SLOTS as [string, ...string[]]).parse(req.params.slot);
  const corpo = JSON.stringify(z.object({ rascunho: z.record(z.unknown()) }).parse(req.body).rascunho);
  if (corpo.length > 300_000) { res.status(413).json({ error: 'Rascunho grande demais.' }); return; }
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  await prisma.$transaction([
    prisma.auditLog.deleteMany({ where: { entidade: ENT_RASCUNHO, entidadeId: slot } }),
    prisma.auditLog.create({ data: { entidade: ENT_RASCUNHO, entidadeId: slot, acao: 'RASCUNHO', autor, payload: corpo } }),
  ]);
  res.json({ ok: true, salvoEm: new Date().toISOString() });
}));

router.delete('/rascunhos/:slot', seguro(async (req, res) => {
  const slot = z.enum(SLOTS as [string, ...string[]]).parse(req.params.slot);
  await limparRascunho(slot, req.authUser?.usuario ?? 'SISTEMA');
  res.status(204).end();
}));

// ── Quais processos foram lançados à mão (BI Executivo → Manual). Só leitura. ──
router.get('/processos', seguro(async (_req, res) => {
  const logs = await prisma.auditLog.findMany({
    where: { entidade: 'ProcessoOperacional', acao: 'LANCAMENTO_MANUAL' },
    select: { entidadeId: true },
  });
  res.json({ ids: [...new Set(logs.map(l => l.entidadeId))] });
}));

// ── Lançamento ──
router.post('/', seguro(async (req, res) => {
  const { processo, sessoes, evidencias, slot } = lancamentoSchema.parse(req.body);
  const criado = new Date(processo.criado_em);
  const finalizado = processo.finalizado_em ? new Date(processo.finalizado_em) : null;
  const status = finalizado ? 'FINALIZADO' : (processo.status === 'PAUSADO' ? 'PAUSADO' : 'EM_ANDAMENTO');
  const agora = Date.now();

  if (criado.getTime() > agora + 5 * 60_000) { res.status(400).json({ error: 'Não é possível lançar horários no futuro.' }); return; }
  if (finalizado && finalizado <= criado) { res.status(400).json({ error: 'O fim do processo precisa ser depois do início.' }); return; }
  if (finalizado && finalizado.getTime() > agora + 5 * 60_000) { res.status(400).json({ error: 'Não é possível lançar horários no futuro.' }); return; }
  if (finalizado && sessoes.some(s => !s.data_hora_fim)) {
    res.status(400).json({ error: 'Processo finalizado não pode ter colaborador sem horário de saída.' }); return;
  }
  for (const s of sessoes) {
    const ini = new Date(s.data_hora_inicio).getTime();
    const fim = s.data_hora_fim ? new Date(s.data_hora_fim).getTime() : null;
    if (fim !== null && !(fim > ini)) { res.status(400).json({ error: `${s.operador_nome}: o fim precisa ser depois do início.` }); return; }
    if (ini < criado.getTime() || (finalizado && fim !== null && fim > finalizado.getTime())) {
      res.status(400).json({ error: `${s.operador_nome}: horário fora do período do processo.` }); return;
    }
    if (ini > agora + 5 * 60_000 || (fim !== null && fim > agora + 5 * 60_000)) {
      res.status(400).json({ error: `${s.operador_nome}: não é possível lançar horários no futuro.` }); return;
    }
  }

  // Processo que continua aberto: a rua precisa estar livre e ninguém pode estar ativo em outra rua.
  if (!finalizado) {
    const ocupada = await prisma.processoOperacional.findFirst({
      where: { rua: processo.rua, status: { not: 'FINALIZADO' } },
      select: { numeroProcesso: true },
    });
    if (ocupada) {
      res.status(409).json({
        error: `A rua ${processo.rua} já tem o processo #${ocupada.numeroProcesso} aberto. ` +
          'Finalize-o antes, ou lance este com o horário de saída de todos (processo finalizado).',
      });
      return;
    }
  }

  // A mesma pessoa não pode estar em duas ruas no mesmo horário (ex.: trocou de rua depois do
  // almoço: as horas de cada rua não podem se sobrepor). Vale para sessões ao vivo e lançadas.
  {
    const MARGEM = 24 * 60 * 60_000;
    const inicios = sessoes.map(s => new Date(s.data_hora_inicio).getTime());
    const fins = sessoes.map(s => (s.data_hora_fim ? new Date(s.data_hora_fim).getTime() : agora));
    const existentes = await prisma.sessaoOperador.findMany({
      where: {
        inicio: { lte: new Date(Math.max(...fins) + MARGEM) },
        OR: [{ fim: null }, { fim: { gte: new Date(Math.min(...inicios) - MARGEM) } }],
      },
      select: { colaboradorNome: true, inicio: true, fim: true, processo: { select: { rua: true, numeroProcesso: true } } },
    });
    const hhmm = (d: Date) => d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    for (const s of sessoes) {
      const k = chaveColaborador(s.operador_nome);
      const ini = new Date(s.data_hora_inicio).getTime();
      const fim = s.data_hora_fim ? new Date(s.data_hora_fim).getTime() : agora;
      const choque = existentes.find(e => chaveColaborador(e.colaboradorNome) === k &&
        e.inicio.getTime() < fim && (e.fim ? e.fim.getTime() : agora) > ini);
      if (choque) {
        res.status(409).json({
          error: `${choque.colaboradorNome} já tem horário na rua ${choque.processo.rua} (processo #${choque.processo.numeroProcesso}) ` +
            `de ${hhmm(choque.inicio)} até ${choque.fim ? hhmm(choque.fim) : 'agora'}, que se sobrepõe a este lançamento. ` +
            'Confira os horários (a mesma pessoa não pode estar em duas ruas ao mesmo tempo).',
        });
        return;
      }
    }
  }

  // Evita lançar o mesmo processo duas vezes (o risco nº 1 do lançamento manual).
  const existente = await prisma.processoOperacional.findFirst({
    where: { OR: [{ id: processo.id }, { numeroProcesso: { equals: processo.numero_processo, mode: 'insensitive' as const } }] },
    select: { numeroProcesso: true, rua: true, status: true },
  });
  if (existente) {
    res.status(409).json({
      error: `O processo #${existente.numeroProcesso} já existe no sistema (rua ${existente.rua}). ` +
        'Se for o mesmo, não lance de novo; se precisar ajustar, peça ao Master para corrigir.',
    });
    return;
  }

  const autor = req.authUser?.usuario ?? 'SISTEMA';
  await prisma.$transaction([
    prisma.processoOperacional.create({
      data: {
        id: processo.id,
        numeroProcesso: processo.numero_processo,
        cliente: processo.cliente_id,
        cacamba: processo.cacamba,
        material: processo.material,
        pesoKg: processo.peso_kg,
        rua: processo.rua,
        molhado: processo.molhado,
        galpao: processo.galpao,
        status,
        criadoEm: criado,
        finalizadoEm: finalizado,
        // Tempo com gente na rua (a noite entre um dia e outro não conta).
        tempoExecucaoMs: BigInt(Math.round(processo.tempo_execucao_ms ??
          ((finalizado ?? new Date(agora)).getTime() - criado.getTime()))),
        execucaoIniciadaEm: status === 'EM_ANDAMENTO'
          ? new Date(processo.execucao_iniciada_em ?? new Date(agora).toISOString())
          : null,
        pausadoEm: status === 'PAUSADO' ? new Date(processo.pausado_em ?? new Date(agora).toISOString()) : null,
        atualizadoPor: autor,
      },
    }),
    prisma.sessaoOperador.createMany({
      data: sessoes.map(s => ({
        id: s.id,
        processoId: processo.id,
        colaboradorNome: s.operador_nome,
        funcao: funcaoPorNome(s.operador_nome),
        inicio: new Date(s.data_hora_inicio),
        fim: s.data_hora_fim ? new Date(s.data_hora_fim) : null,
        descontoAlmocoMin: 0,
        status: s.status,
        motivoParada: s.motivo_parada ?? null,
      })),
    }),
    prisma.auditLog.create({
      data: {
        entidade: 'ProcessoOperacional',
        entidadeId: processo.id,
        acao: 'LANCAMENTO_MANUAL',
        autor,
        payload: JSON.stringify({ processo, totalSessoes: sessoes.length, fotos: evidencias?.length ?? 0 }),
      },
    }),
    // Fotos tiradas no rascunho passam a pertencer ao processo.
    prisma.evidenciaOperacional.updateMany({
      where: { id: { in: evidencias ?? [] }, processoId: null },
      data: { processoId: processo.id, rua: processo.rua },
    }),
  ]);
  if (slot) await limparRascunho(slot, autor);

  res.status(201).json({ ok: true, id: processo.id, status });
}));

export default router;
