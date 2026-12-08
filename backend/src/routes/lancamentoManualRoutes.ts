/**
 * Lançamento manual — rota isolada.
 *
 *   POST /api/operations/lancamento-manual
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

const router = Router();

const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const iso = z.string().datetime();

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
    finalizado_em: iso,
  }),
  sessoes: z.array(z.object({
    id: z.string().min(1).max(100),
    operador_nome: z.string().trim().min(2).max(160),
    data_hora_inicio: iso,
    data_hora_fim: iso,
    status: z.enum(['PAUSADO', 'FINALIZADO']),
    motivo_parada: z.string().max(240).nullable().optional(),
  })).min(1, 'Informe pelo menos um colaborador.').max(500),
});

function funcaoPorNome(nome: string): string {
  if (/\bempilhadeirista\b/i.test(nome)) return 'Empilhadeirista';
  if (/\btratorista\b/i.test(nome)) return 'Tratorista';
  return 'Operador';
}

router.post('/', seguro(async (req, res) => {
  const { processo, sessoes } = lancamentoSchema.parse(req.body);
  const criado = new Date(processo.criado_em);
  const finalizado = new Date(processo.finalizado_em);
  const agora = Date.now();

  if (finalizado <= criado) { res.status(400).json({ error: 'O fim do processo precisa ser depois do início.' }); return; }
  if (finalizado.getTime() > agora + 5 * 60_000) { res.status(400).json({ error: 'Não é possível lançar horários no futuro.' }); return; }
  for (const s of sessoes) {
    const ini = new Date(s.data_hora_inicio).getTime();
    const fim = new Date(s.data_hora_fim).getTime();
    if (!(fim > ini)) { res.status(400).json({ error: `${s.operador_nome}: o fim precisa ser depois do início.` }); return; }
    if (ini < criado.getTime() || fim > finalizado.getTime()) {
      res.status(400).json({ error: `${s.operador_nome}: horário fora do período do processo.` }); return;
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
        status: 'FINALIZADO',
        criadoEm: criado,
        finalizadoEm: finalizado,
        tempoExecucaoMs: BigInt(finalizado.getTime() - criado.getTime()),
        execucaoIniciadaEm: null,
        pausadoEm: null,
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
        fim: new Date(s.data_hora_fim),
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
        payload: JSON.stringify({ processo, totalSessoes: sessoes.length }),
      },
    }),
  ]);

  res.status(201).json({ ok: true, id: processo.id });
}));

export default router;
