import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { calcularSweepLineHH } from '../domain/sweepLineEngine.js';

const iniciarSchema = z.object({
  colaboradorIds: z.array(z.string().min(1)).min(1, 'Selecione ao menos um colaborador'),
  ruaId: z.string().min(1, 'Rua é obrigatória'),
  maquinaId: z.string().optional().nullable(),
  atividadeId: z.string().min(1, 'Atividade é obrigatória'),
  inicio: z.string().datetime().optional(),
  observacao: z.string().optional(),
});

const encerrarSchema = z.object({
  fim: z.string().datetime('Hora fim obrigatória em formato ISO'),
  almocoDeduzidoMin: z.number().int().min(0).default(0),
  quantidade: z.number().min(0, 'Quantidade/Peso não pode ser negativa'),
  observacao: z.string().optional(),
});

const pausaSchema = z.object({
  inicio: z.string().datetime(),
  fim: z.string().datetime(),
  motivo: z.enum(['ALMOCO', 'BANHEIRO', 'MANUTENCAO', 'OUTROS']),
});

const trocarFrenteSchema = z.object({
  novaRuaId: z.string().min(1),
  novaMaquinaId: z.string().optional().nullable(),
  quantidadeParcial: z.number().min(0).default(0),
});

async function recalcularSweepLineColaborador(colaboradorId: string, dataRef: Date) {
  const inicioDia = new Date(dataRef);
  inicioDia.setHours(0, 0, 0, 0);
  const fimDia = new Date(dataRef);
  fimDia.setHours(23, 59, 59, 999);

  const apontamentos = await prisma.apontamento.findMany({
    where: {
      colaboradorId,
      status: 'CONCLUIDO',
      fim: { not: null },
      inicio: { gte: inicioDia, lte: fimDia },
    },
    include: { pausas: true },
  });

  if (apontamentos.length === 0) return;

  const metricsMap = calcularSweepLineHH(
    apontamentos.map((a) => ({
      id: a.id,
      colaboradorId: a.colaboradorId,
      inicio: a.inicio,
      fim: a.fim!,
      almocoDeduzidoMin: a.almocoDeduzidoMin,
      pausas: a.pausas.map((p) => ({ inicio: p.inicio, fim: p.fim })),
    }))
  );

  await Promise.all(
    apontamentos.map((a) =>
      prisma.apontamento.update({
        where: { id: a.id },
        data: {
          hhBruto: metricsMap[a.id].hhBruto,
          hhRateado: metricsMap[a.id].hhRateado,
        },
      })
    )
  );
}

export const listarApontamentos = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { status, colaboradorId, ruaId, dataInicio, dataFim } = req.query;

    const where: Record<string, unknown> = {};
    if (status) where.status = String(status);
    if (colaboradorId) where.colaboradorId = String(colaboradorId);
    if (ruaId) where.ruaId = String(ruaId);
    if (dataInicio || dataFim) {
      where.inicio = {
        ...(dataInicio ? { gte: new Date(String(dataInicio)) } : {}),
        ...(dataFim ? { lte: new Date(String(dataFim)) } : {}),
      };
    }

    const apontamentos = await prisma.apontamento.findMany({
      where,
      include: {
        colaborador: true,
        rua: true,
        maquina: true,
        atividade: true,
        pausas: true,
      },
      orderBy: { inicio: 'desc' },
      take: 300,
    });

    res.json(apontamentos);
  } catch (err) {
    next(err);
  }
};

export const iniciarApontamento = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const data = iniciarSchema.parse(req.body);
    const inicio = data.inicio ? new Date(data.inicio) : new Date();

    const criados = await Promise.all(
      data.colaboradorIds.map((colaboradorId) =>
        prisma.apontamento.create({
          data: {
            colaboradorId,
            ruaId: data.ruaId,
            maquinaId: data.maquinaId ?? null,
            atividadeId: data.atividadeId,
            inicio,
            status: 'EM_ANDAMENTO',
            observacao: data.observacao,
          },
          include: {
            colaborador: true,
            rua: true,
            maquina: true,
            atividade: true,
          },
        })
      )
    );

    await prisma.auditLog.create({
      data: {
        entidade: 'Apontamento',
        entidadeId: criados.map((c) => c.id).join(','),
        acao: 'CREATE_BATCH',
        payload: JSON.stringify({ count: criados.length, ruaId: data.ruaId }),
      },
    });

    res.status(201).json(criados);
  } catch (err) {
    next(err);
  }
};

export const encerrarApontamento = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const data = encerrarSchema.parse(req.body);
    const atual = await prisma.apontamento.findUnique({
      where: { id: String(req.params.id) },
    });

    if (!atual) {
      res.status(404).json({ error: 'Apontamento não encontrado' });
      return;
    }

    const fim = new Date(data.fim);
    if (fim <= atual.inicio) {
      res.status(400).json({ error: 'Hora fim deve ser posterior à hora início' });
      return;
    }

    await prisma.apontamento.update({
      where: { id: atual.id },
      data: {
        fim,
        almocoDeduzidoMin: data.almocoDeduzidoMin,
        quantidade: data.quantidade,
        observacao: data.observacao ?? atual.observacao,
        status: 'CONCLUIDO',
      },
    });

    await recalcularSweepLineColaborador(atual.colaboradorId, atual.inicio);

    const atualizado = await prisma.apontamento.findUnique({
      where: { id: atual.id },
      include: {
        colaborador: true,
        rua: true,
        maquina: true,
        atividade: true,
        pausas: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        entidade: 'Apontamento',
        entidadeId: atual.id,
        acao: 'CLOSE',
        payload: JSON.stringify({
          fim: data.fim,
          almocoDeduzidoMin: data.almocoDeduzidoMin,
          quantidade: data.quantidade,
          hhRateado: atualizado?.hhRateado,
        }),
      },
    });

    res.json(atualizado);
  } catch (err) {
    next(err);
  }
};

export const adicionarPausa = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const data = pausaSchema.parse(req.body);
    const ap = await prisma.apontamento.findUnique({
      where: { id: String(req.params.id) },
    });
    if (!ap) {
      res.status(404).json({ error: 'Apontamento não encontrado' });
      return;
    }

    const pausa = await prisma.pausaApontamento.create({
      data: {
        apontamentoId: ap.id,
        inicio: new Date(data.inicio),
        fim: new Date(data.fim),
        motivo: data.motivo,
      },
    });

    if (ap.status === 'CONCLUIDO') {
      await recalcularSweepLineColaborador(ap.colaboradorId, ap.inicio);
    }

    res.status(201).json(pausa);
  } catch (err) {
    next(err);
  }
};

export const trocarRuaEmTempoReal = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const data = trocarFrenteSchema.parse(req.body);
    const atual = await prisma.apontamento.findUnique({
      where: { id: String(req.params.id) },
    });
    if (!atual || atual.status !== 'EM_ANDAMENTO') {
      res.status(400).json({ error: 'Apontamento não está em andamento' });
      return;
    }

    const agora = new Date();
    await prisma.apontamento.update({
      where: { id: atual.id },
      data: {
        fim: agora,
        quantidade: data.quantidadeParcial,
        status: 'CONCLUIDO',
      },
    });

    await recalcularSweepLineColaborador(atual.colaboradorId, atual.inicio);

    const novo = await prisma.apontamento.create({
      data: {
        colaboradorId: atual.colaboradorId,
        ruaId: data.novaRuaId,
        maquinaId: data.novaMaquinaId ?? atual.maquinaId,
        atividadeId: atual.atividadeId,
        inicio: agora,
        status: 'EM_ANDAMENTO',
      },
      include: {
        colaborador: true,
        rua: true,
        maquina: true,
        atividade: true,
      },
    });

    res.json({ encerradoId: atual.id, novoApontamento: novo });
  } catch (err) {
    next(err);
  }
};
