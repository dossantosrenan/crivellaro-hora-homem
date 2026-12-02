import { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import {
  calcularMetricasProdutividade,
  FaixaProdutividade,
} from '../domain/productivityMetrics.js';

export const getAnalyticsDashboard = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const {
      dataInicio,
      dataFim,
      ruaId,
      maquinaId,
      colaboradorId,
      atividadeId,
      faixa,
    } = req.query;

    const where: Record<string, unknown> = { status: 'CONCLUIDO' };
    if (ruaId) where.ruaId = String(ruaId);
    if (maquinaId) where.maquinaId = String(maquinaId);
    if (colaboradorId) where.colaboradorId = String(colaboradorId);
    if (atividadeId) where.atividadeId = String(atividadeId);
    if (dataInicio || dataFim) {
      where.inicio = {
        ...(dataInicio ? { gte: new Date(String(dataInicio)) } : {}),
        ...(dataFim ? { lte: new Date(String(dataFim)) } : {}),
      };
    }

    const [concluidos, emAndamentoCount] = await Promise.all([
      prisma.apontamento.findMany({
        where,
        include: {
          colaborador: true,
          rua: true,
          maquina: true,
          atividade: true,
        },
        orderBy: { inicio: 'asc' },
      }),
      prisma.apontamento.count({ where: { status: 'EM_ANDAMENTO' } }),
    ]);

    // Enriquece cada apontamento com métricas de produtividade e aplica filtro de faixa se houver
    const enriquecidos = concluidos
      .map((ap) => {
        const prod = calcularMetricasProdutividade(
          ap.quantidade,
          ap.hhRateado,
          ap.atividade.metaPorHH
        );
        return { ...ap, ...prod };
      })
      .filter((ap) =>
        faixa ? ap.faixa === (String(faixa) as FaixaProdutividade) : true
      );

    let totalHHRateado = 0;
    let totalHHBruto = 0;
    let totalProducao = 0;
    let somaAderencia = 0;

    const colabMap = new Map<
      string,
      {
        colaboradorId: string;
        nome: string;
        matricula: string;
        cargo: string;
        hhRateado: number;
        quantidade: number;
        aderenciaSoma: number;
        count: number;
      }
    >();

    const ruaMap = new Map<
      string,
      {
        ruaId: string;
        codigo: string;
        nome: string;
        setor: string;
        hhRateado: number;
        quantidade: number;
        aderenciaSoma: number;
        count: number;
      }
    >();

    const diaMap = new Map<
      string,
      { data: string; hhRateado: number; quantidade: number; apontamentos: number }
    >();

    for (const ap of enriquecidos) {
      totalHHRateado += ap.hhRateado;
      totalHHBruto += ap.hhBruto;
      totalProducao += ap.quantidade;
      somaAderencia += ap.aderenciaSLA;

      // Colaborador
      const c = colabMap.get(ap.colaboradorId) ?? {
        colaboradorId: ap.colaboradorId,
        nome: ap.colaborador.nome,
        matricula: ap.colaborador.matricula,
        cargo: ap.colaborador.cargo,
        hhRateado: 0,
        quantidade: 0,
        aderenciaSoma: 0,
        count: 0,
      };
      c.hhRateado += ap.hhRateado;
      c.quantidade += ap.quantidade;
      c.aderenciaSoma += ap.aderenciaSLA;
      c.count += 1;
      colabMap.set(ap.colaboradorId, c);

      // Rua
      const r = ruaMap.get(ap.ruaId) ?? {
        ruaId: ap.ruaId,
        codigo: ap.rua.codigo,
        nome: ap.rua.nome,
        setor: ap.rua.setor,
        hhRateado: 0,
        quantidade: 0,
        aderenciaSoma: 0,
        count: 0,
      };
      r.hhRateado += ap.hhRateado;
      r.quantidade += ap.quantidade;
      r.aderenciaSoma += ap.aderenciaSLA;
      r.count += 1;
      ruaMap.set(ap.ruaId, r);

      // Dia
      const diaKey = ap.inicio.toISOString().slice(0, 10);
      const d = diaMap.get(diaKey) ?? {
        data: diaKey,
        hhRateado: 0,
        quantidade: 0,
        apontamentos: 0,
      };
      d.hhRateado += ap.hhRateado;
      d.quantidade += ap.quantidade;
      d.apontamentos += 1;
      diaMap.set(diaKey, d);
    }

    const colabStats = Array.from(colabMap.values()).map((c) => {
      const aderenciaMedia = Math.round((c.aderenciaSoma / c.count) * 10) / 10;
      const participacaoPct =
        totalHHRateado > 0
          ? Math.round((c.hhRateado / totalHHRateado) * 10_000) / 100
          : 0;
      return {
        colaboradorId: c.colaboradorId,
        nome: c.nome,
        matricula: c.matricula,
        cargo: c.cargo,
        hhRateado: Math.round(c.hhRateado * 100) / 100,
        quantidade: Math.round(c.quantidade * 10) / 10,
        aderenciaSLA: aderenciaMedia,
        participacaoPct,
        apontamentos: c.count,
      };
    });

    const top10MaisProdutivos = [...colabStats]
      .sort((a, b) => b.aderenciaSLA - a.aderenciaSLA)
      .slice(0, 10);

    const top10MenosProdutivos = [...colabStats]
      .sort((a, b) => a.aderenciaSLA - b.aderenciaSLA)
      .slice(0, 10);

    const rankingRuas = Array.from(ruaMap.values())
      .map((r) => ({
        ruaId: r.ruaId,
        codigo: r.codigo,
        nome: r.nome,
        setor: r.setor,
        hhRateado: Math.round(r.hhRateado * 100) / 100,
        quantidade: Math.round(r.quantidade * 10) / 10,
        aderenciaSLA: Math.round((r.aderenciaSoma / r.count) * 10) / 10,
        apontamentos: r.count,
      }))
      .sort((a, b) => b.hhRateado - a.hhRateado);

    const evolucaoDiaria = Array.from(diaMap.values()).map((d) => ({
      ...d,
      hhRateado: Math.round(d.hhRateado * 100) / 100,
      quantidade: Math.round(d.quantidade * 10) / 10,
    }));

    res.json({
      kpis: {
        totalHHRateado: Math.round(totalHHRateado * 100) / 100,
        totalHHBruto: Math.round(totalHHBruto * 100) / 100,
        totalProducao: Math.round(totalProducao * 10) / 10,
        rendimentoMedio:
          totalHHRateado > 0
            ? Math.round((totalProducao / totalHHRateado) * 100) / 100
            : 0,
        aderenciaSLAMedia:
          enriquecidos.length > 0
            ? Math.round((somaAderencia / enriquecidos.length) * 10) / 10
            : 0,
        totalApontamentos: enriquecidos.length,
        emAndamento: emAndamentoCount,
      },
      top10MaisProdutivos,
      top10MenosProdutivos,
      rankingRuas,
      participacaoIndividual: [...colabStats].sort(
        (a, b) => b.hhRateado - a.hhRateado
      ),
      evolucaoDiaria,
    });
  } catch (err) {
    next(err);
  }
};
