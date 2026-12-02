import { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { calcularSweepLineHH } from '../domain/sweepLineEngine.js';
import { calcularMetricasProdutividade } from '../domain/productivityMetrics.js';

export type TipoVinculo = 'CLT' | 'AGENCIA';

interface ExtendedMetadata {
  vinculos: Record<string, TipoVinculo>;
  capacidadesRuas: Record<string, number>;
}

const META_PATH = path.resolve(process.cwd(), 'prisma', 'extended_metadata.json');

function readMeta(): ExtendedMetadata {
  try {
    if (fs.existsSync(META_PATH)) {
      return JSON.parse(fs.readFileSync(META_PATH, 'utf-8')) as ExtendedMetadata;
    }
  } catch {
    // fallback
  }
  return { vinculos: {}, capacidadesRuas: {} };
}

function writeMeta(meta: ExtendedMetadata) {
  fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2), 'utf-8');
}

const vinculoSchema = z.object({
  vinculo: z.enum(['CLT', 'AGENCIA']),
});

const capacidadeRuaSchema = z.object({
  capacidadeMax: z.number().int().min(1).max(100),
});

export const getMetadataEstendida = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const meta = readMeta();
    res.json(meta);
  } catch (err) {
    next(err);
  }
};

export const setVinculoColaborador = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const id = String(req.params.id);
    const { vinculo } = vinculoSchema.parse(req.body);
    const meta = readMeta();
    meta.vinculos[id] = vinculo;
    writeMeta(meta);

    await prisma.auditLog.create({
      data: {
        entidade: 'Colaborador',
        entidadeId: id,
        acao: 'UPDATE_VINCULO',
        payload: JSON.stringify({ vinculo }),
      },
    });

    res.json({ colaboradorId: id, vinculo });
  } catch (err) {
    next(err);
  }
};

export const setCapacidadeRua = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const id = String(req.params.id);
    const { capacidadeMax } = capacidadeRuaSchema.parse(req.body);
    const meta = readMeta();
    meta.capacidadesRuas[id] = capacidadeMax;
    writeMeta(meta);

    await prisma.auditLog.create({
      data: {
        entidade: 'Rua',
        entidadeId: id,
        acao: 'UPDATE_CAPACIDADE',
        payload: JSON.stringify({ capacidadeMax }),
      },
    });

    res.json({ ruaId: id, capacidadeMax });
  } catch (err) {
    next(err);
  }
};

export const desligarColaborador = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const id = String(req.params.id);
    const colab = await prisma.colaborador.findUnique({ where: { id } });
    if (!colab) {
      res.status(404).json({ error: 'Colaborador não encontrado' });
      return;
    }

    const agora = new Date();

    // 1. Encerra imediatamente alocações ativas em andamento
    const ativos = await prisma.apontamento.findMany({
      where: { colaboradorId: id, status: 'EM_ANDAMENTO' },
      include: { pausas: true },
    });

    for (const ap of ativos) {
      await prisma.apontamento.update({
        where: { id: ap.id },
        data: {
          fim: agora,
          status: 'CONCLUIDO',
          observacao: ap.observacao
            ? `${ap.observacao} | Encerrado por desligamento`
            : 'Encerrado por desligamento',
        },
      });
    }

    // Recalcula Sweep-Line se houve encerramento
    if (ativos.length > 0) {
      const inicioDia = new Date(agora);
      inicioDia.setHours(0, 0, 0, 0);
      const fimDia = new Date(agora);
      fimDia.setHours(23, 59, 59, 999);

      const doDia = await prisma.apontamento.findMany({
        where: {
          colaboradorId: id,
          status: 'CONCLUIDO',
          fim: { not: null },
          inicio: { gte: inicioDia, lte: fimDia },
        },
        include: { pausas: true },
      });

      const metrics = calcularSweepLineHH(
        doDia.map((a) => ({
          id: a.id,
          colaboradorId: a.colaboradorId,
          inicio: a.inicio,
          fim: a.fim!,
          almocoDeduzidoMin: a.almocoDeduzidoMin,
          pausas: a.pausas.map((p) => ({ inicio: p.inicio, fim: p.fim })),
        }))
      );

      await Promise.all(
        doDia.map((a) =>
          prisma.apontamento.update({
            where: { id: a.id },
            data: {
              hhBruto: metrics[a.id]?.hhBruto ?? a.hhBruto,
              hhRateado: metrics[a.id]?.hhRateado ?? a.hhRateado,
            },
          })
        )
      );
    }

    // 2. Marca colaborador como inativo mantendo histórico intacto
    const atualizado = await prisma.colaborador.update({
      where: { id },
      data: { ativo: false },
    });

    await prisma.auditLog.create({
      data: {
        entidade: 'Colaborador',
        entidadeId: id,
        acao: 'DESLIGAMENTO',
        payload: JSON.stringify({
          alocacoesEncerradas: ativos.length,
          dataDesligamento: agora.toISOString(),
        }),
      },
    });

    res.json({
      colaborador: atualizado,
      alocacoesEncerradas: ativos.length,
    });
  } catch (err) {
    next(err);
  }
};

export const getColaboradorDrilldown = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const id = String(req.params.id);
    const colab = await prisma.colaborador.findUnique({ where: { id } });
    if (!colab) {
      res.status(404).json({ error: 'Colaborador não encontrado' });
      return;
    }

    const meta = readMeta();
    const vinculo = meta.vinculos[id] ?? 'CLT';

    const apontamentos = await prisma.apontamento.findMany({
      where: { colaboradorId: id },
      include: { rua: true, maquina: true, atividade: true },
      orderBy: { inicio: 'desc' },
    });

    let totalHH = 0;
    let totalProducao = 0;
    const ruasMap = new Map<
      string,
      { codigo: string; nome: string; hhRateado: number; quantidade: number; count: number }
    >();

    for (const ap of apontamentos) {
      if (ap.status === 'CONCLUIDO') {
        totalHH += ap.hhRateado;
        totalProducao += ap.quantidade;
        const r = ruasMap.get(ap.ruaId) ?? {
          codigo: ap.rua.codigo,
          nome: ap.rua.nome,
          hhRateado: 0,
          quantidade: 0,
          count: 0,
        };
        r.hhRateado += ap.hhRateado;
        r.quantidade += ap.quantidade;
        r.count += 1;
        ruasMap.set(ap.ruaId, r);
      }
    }

    const metricas = calcularMetricasProdutividade(totalProducao, totalHH, 200);

    res.json({
      colaborador: { ...colab, vinculo },
      resumo: {
        totalHH: Math.round(totalHH * 100) / 100,
        totalProducao: Math.round(totalProducao * 10) / 10,
        rendimento: metricas.rendimento,
        esforco: metricas.esforco,
        totalApontamentos: apontamentos.length,
      },
      ruasAtuadas: Array.from(ruasMap.values()),
      historico: apontamentos.slice(0, 50),
    });
  } catch (err) {
    next(err);
  }
};
