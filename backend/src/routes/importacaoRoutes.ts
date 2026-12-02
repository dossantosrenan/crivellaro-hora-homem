import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

const router = Router();

const loteItemSchema = z.object({
  data: z.string().min(1),
  galpao: z.string().default('G2'),
  cliente: z.string().default(''),
  processo: z.string().default(''),
  cacamba: z.string().default(''),
  material: z.string().min(1),
  pesoKg: z.number().nonnegative(),
  rua: z.string().min(1),
  molhado: z.boolean().default(false),
  operadores: z.array(z.string().min(1)).min(1),
  horaInicio: z.string().min(1),
  horaFim: z.string().min(1),
  almocoMin: z.number().nonnegative().default(0),
});

const loteSchema = z.object({
  autor: z.string().default('IMPORTACAO_EXCEL'),
  itens: z.array(loteItemSchema).min(1),
});

function parseDateTime(dateStr: string, timeStr: string): Date {
  const cleanTime = timeStr.trim().length === 5 ? `${timeStr.trim()}:00` : timeStr.trim();
  const parsed = new Date(`${dateStr.trim()}T${cleanTime}`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date();
  }
  return parsed;
}

router.post('/lote', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = loteSchema.parse(req.body);

    const result = await prisma.$transaction(async (tx) => {
      let importedCount = 0;

      for (const item of payload.itens) {
        const ruaCodigo = item.rua.trim();
        let rua = await tx.rua.findUnique({ where: { codigo: ruaCodigo } });
        if (!rua) {
          rua = await tx.rua.create({
            data: {
              codigo: ruaCodigo,
              nome: `Rua ${ruaCodigo}`,
              setor: item.galpao || 'G2',
              ativo: true,
            },
          });
        }

        const ativCodigo = item.material
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '_')
          .slice(0, 24);
        let atividade = await tx.atividade.findUnique({ where: { codigo: ativCodigo } });
        if (!atividade) {
          atividade = await tx.atividade.create({
            data: {
              codigo: ativCodigo || 'TRIAGEM',
              nome: item.material.trim(),
              unidadeMedida: 'KG',
              metaPorHH: 500,
              ativo: true,
            },
          });
        }

        const inicio = parseDateTime(item.data, item.horaInicio);
        const fim = parseDateTime(item.data, item.horaFim);
        const diffHours = Math.max(0, (fim.getTime() - inicio.getTime()) / 3_600_000);
        const hhBruto = Math.max(0, diffHours - item.almocoMin / 60);
        const hhRateado = item.operadores.length > 0 ? hhBruto : 0;
        const pesoPorOperador =
          item.operadores.length > 0 ? item.pesoKg / item.operadores.length : item.pesoKg;

        const obsParts = [
          item.cliente ? `Cliente: ${item.cliente}` : null,
          item.processo ? `Processo: ${item.processo}` : null,
          item.cacamba ? `Caçamba: ${item.cacamba}` : null,
          item.molhado ? 'Material Molhado' : null,
        ].filter(Boolean);

        for (const opNome of item.operadores) {
          const matricula = `IMP-${opNome
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, '')
            .slice(0, 12)}`;

          let colaborador = await tx.colaborador.findUnique({ where: { matricula } });
          if (!colaborador) {
            colaborador = await tx.colaborador.create({
              data: {
                matricula,
                nome: opNome.trim(),
                cargo: 'Operador de Triagem',
                turno: 'MANHA',
                ativo: true,
              },
            });
          }

          await tx.apontamento.create({
            data: {
              colaboradorId: colaborador.id,
              ruaId: rua.id,
              atividadeId: atividade.id,
              inicio,
              fim,
              almocoDeduzidoMin: Math.round(item.almocoMin),
              quantidade: Number(pesoPorOperador.toFixed(2)),
              status: 'CONCLUIDO',
              observacao: obsParts.join(' | ') || null,
              hhBruto: Number(hhBruto.toFixed(4)),
              hhRateado: Number(hhRateado.toFixed(4)),
            },
          });
          importedCount += 1;
        }
      }

      await tx.auditLog.create({
        data: {
          entidade: 'Apontamento',
          entidadeId: 'LOTE_EXCEL',
          acao: 'IMPORTACAO_PLANILHA',
          payload: JSON.stringify({
            linhasRecebidas: payload.itens.length,
            apontamentosCriados: importedCount,
          }),
          autor: payload.autor,
        },
      });

      return { importedCount };
    });

    res.status(201).json({
      ok: true,
      importedCount: result.importedCount,
      message: `${result.importedCount} apontamento(s) importado(s) com sucesso.`,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
