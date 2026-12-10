import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { carregarBloqueios, carregarReaberturas, listarExcluidos } from '../lib/protecaoSincronizacao.js';

const processSchema = z.object({
  id: z.string().min(1).max(100),
  numero_processo: z.string().max(100),
  galpao: z.string().max(20).nullable().optional(),
  cliente_id: z.string().max(160),
  cacamba: z.string().max(100),
  material: z.string().max(100),
  peso_kg: z.number().finite().nonnegative(),
  rua: z.string().min(1).max(40),
  molhado: z.boolean(),
  status: z.enum(['EM_ANDAMENTO', 'PAUSADO', 'FINALIZADO']),
  criado_em: z.string().datetime(),
  finalizado_em: z.string().datetime().nullable(),
  tempo_execucao_ms: z.number().finite().nonnegative().optional(),
  execucao_iniciada_em: z.string().datetime().nullable().optional(),
  pausado_em: z.string().datetime().nullable().optional(),
  /** Versão do banco que o aparelho conhecia (ver saveOperationalSnapshot). */
  versao: z.string().datetime().nullable().optional(),
});

const allocationSchema = z.object({
  id: z.string().min(1).max(100),
  processo_id: z.string().min(1).max(100),
  rua: z.string().min(1).max(40),
  operador_nome: z.string().min(1).max(160),
  data_hora_inicio: z.string().datetime(),
  data_hora_fim: z.string().datetime().nullable(),
  desconto_almoco_min: z.number().int().nonnegative().max(1440),
  status: z.enum(['ATIVO', 'PAUSADO', 'TRANSFERIDO', 'FINALIZADO']),
  motivo_parada: z.string().max(300).optional(),
  versao: z.string().datetime().nullable().optional(),
});

const snapshotSchema = z.object({
  processos: z.array(processSchema).max(10000),
  alocacoes: z.array(allocationSchema).max(100000),
});

const reportQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  rua: z.string().max(40).optional(),
});

const evidenceSchema = z.object({
  id: z.string().min(1).max(100),
  processoId: z.string().max(100).nullable(),
  rua: z.string().min(1).max(40),
  categoria: z.enum(['CDR', 'BALANÇA', 'CAÇAMBA']),
  observacao: z.string().max(2000).default(''),
  dataUrl: z.string().max(6 * 1024 * 1024),
  localizacao: z.string().max(200).default('Localização não informada'),
  capturadaEm: z.string().datetime(),
});

const evidenceQuerySchema = z.object({
  processoId: z.string().max(100).optional(),
  rua: z.string().max(40).optional(),
  /** Fotos específicas (ex.: as do Lançamento Manual), separadas por vírgula. */
  ids: z.string().max(5000).optional(),
  /** foto (padrão, como sempre foi) | video | todas. Vídeo vem sem o arquivo: use /evidence/:id/arquivo. */
  midia: z.enum(['foto', 'video', 'todas']).optional(),
});

/** Vídeo de evidência: até 40 MB (≈ 1 a 2 min no celular em qualidade normal). */
export const LIMITE_VIDEO_BYTES = 40 * 1024 * 1024;
const TIPOS_VIDEO = ['video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp', 'video/x-matroska'];

const videoQuerySchema = z.object({
  id: z.string().min(1).max(100),
  processoId: z.string().max(100).optional().transform(v => v || null),
  rua: z.string().min(1).max(40),
  categoria: z.enum(['CDR', 'BALANÇA', 'CAÇAMBA']),
  observacao: z.string().max(2000).default(''),
  localizacao: z.string().max(200).default('Localização não informada'),
  capturadaEm: z.string().datetime(),
});

function roleFromName(name: string): string {
  if (/\bempilhadeirista\b/i.test(name)) return 'Empilhadeirista';
  if (/\btratorista\b/i.test(name)) return 'Tratorista';
  return 'Operador';
}

function asMinutes(start: Date, end: Date, lunchMinutes: number): number {
  const elapsed = Math.max(0, end.getTime() - start.getTime()) / 60000;
  return Math.max(0, elapsed - lunchMinutes);
}

function auditValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  return value;
}

function valuesEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(auditValue(left)) === JSON.stringify(auditValue(right));
}

async function writeOperationalAudit(
  transaction: Prisma.TransactionClient,
  entity: string,
  entityId: string,
  actor: string,
  previous: Record<string, unknown> | null,
  next: Record<string, unknown>,
  changedFields: string[]
) {
  await transaction.auditLog.create({
    data: {
      entidade: entity,
      entidadeId: entityId,
      acao: previous ? 'UPDATE' : 'CREATE',
      payload: JSON.stringify({
        alterados: Object.fromEntries(changedFields.map(field => [field, {
          antes: previous ? auditValue(previous[field]) : null,
          depois: auditValue(next[field]),
        }])),
      }),
      autor: actor,
    },
  });
}

export async function getOperationalSnapshot(_req: Request, res: Response) {
  const processes = await prisma.processoOperacional.findMany({ orderBy: { criadoEm: 'desc' } });
  const allocations = await prisma.sessaoOperador.findMany({
    include: { processo: { select: { rua: true } } },
    orderBy: { inicio: 'desc' },
  });
  const reaberturas = await carregarReaberturas(prisma);

  res.json({
    excluidos: await listarExcluidos(),
    processos: processes.map(process => ({
      id: process.id,
      numero_processo: process.numeroProcesso,
      cliente_id: process.cliente,
      cacamba: process.cacamba,
      material: process.material,
      peso_kg: process.pesoKg,
      rua: process.rua,
      molhado: process.molhado,
      status: process.status,
      criado_em: process.criadoEm.toISOString(),
      finalizado_em: process.finalizadoEm?.toISOString() ?? null,
      tempo_execucao_ms: Number(process.tempoExecucaoMs),
      execucao_iniciada_em: process.execucaoIniciadaEm?.toISOString() ?? null,
      pausado_em: process.pausadoEm?.toISOString() ?? null,
      galpao: process.galpao ?? null,
      versao: process.updatedAt.toISOString(),
      // Reaberto pelo Master: o aparelho descarta a cópia antiga "finalizada".
      ...(reaberturas.has(process.id) ? { reaberto_em: reaberturas.get(process.id)!.toISOString() } : {}),
    })),
    alocacoes: allocations.map(allocation => ({
      id: allocation.id,
      processo_id: allocation.processoId,
      rua: allocation.processo.rua,
      operador_nome: allocation.colaboradorNome,
      data_hora_inicio: allocation.inicio.toISOString(),
      data_hora_fim: allocation.fim?.toISOString() ?? null,
      desconto_almoco_min: allocation.descontoAlmocoMin,
      status: allocation.status,
      motivo_parada: allocation.motivoParada ?? undefined,
      versao: allocation.updatedAt.toISOString(),
    })),
  });
}

/**
 * PUT /api/operations/snapshot — grava o que o aparelho alterou.
 *
 * Proteção contra dois aparelhos na mesma rua (um apagando o trabalho do outro):
 * o app novo manda em cada processo/sessão a `versao` que ele conhecia (o updatedAt
 * do banco quando leu). Se o banco já tem uma versão diferente, outro aparelho (ou o
 * Master) mexeu antes: a alteração é RECUSADA e o id volta em `conflitos`, para o
 * aparelho trocar a cópia dele pela do banco e avisar a pessoa.
 *  - `versao` null = o aparelho acha que o item é novo.
 *  - Sem `versao` (app antigo ainda aberto) = grava como antes, sem conferir.
 *  - Conteúdo igual ao do banco nunca é conflito (ex.: reenvio depois de a resposta se perder).
 */
export async function saveOperationalSnapshot(req: Request, res: Response) {
  const snapshot = snapshotSchema.parse(req.body);
  const processIds = new Set(snapshot.processos.map(process => process.id));
  const semProcessoNoEnvio = [...new Set(
    snapshot.alocacoes.map(allocation => allocation.processo_id).filter(id => !processIds.has(id))
  )];
  if (semProcessoNoEnvio.length) {
    // O app novo só envia o que mudou: a sessão pode ser de um processo que já está no banco.
    const noBanco = await prisma.processoOperacional.findMany({ where: { id: { in: semProcessoNoEnvio } }, select: { id: true } });
    if (noBanco.length !== semProcessoNoEnvio.length) {
      res.status(400).json({ error: 'Toda sessão precisa pertencer a um processo existente.' });
      return;
    }
  }

  const versoes = { processos: {} as Record<string, string>, alocacoes: {} as Record<string, string> };
  const conflitos = { processos: [] as string[], alocacoes: [] as string[] };

  await prisma.$transaction(async transaction => {
    const actor = req.authUser?.usuario ?? 'SISTEMA';
    // Lê tudo de uma vez (2 consultas) em vez de 1 consulta por linha: com muitas
    // linhas o banco remoto estourava o tempo da transação e NADA era salvo.
    const [processosAntes, sessoesAntes] = await Promise.all([
      transaction.processoOperacional.findMany({ where: { id: { in: snapshot.processos.map(p => p.id) } } }),
      transaction.sessaoOperador.findMany({ where: { id: { in: snapshot.alocacoes.map(a => a.id) } } }),
    ]);
    const processoAntes = new Map(processosAntes.map(p => [p.id, p]));
    const sessaoAntes = new Map(sessoesAntes.map(s => [s.id, s]));
    const idsProcessosDasSessoes = [...new Set([...snapshot.processos.map(p => p.id), ...snapshot.alocacoes.map(a => a.processo_id)])];
    // Trava: finalizados só mudam pela correção do Master; excluídos não voltam.
    const bloqueio = await carregarBloqueios(
      transaction,
      idsProcessosDasSessoes,
      snapshot.alocacoes.map(allocation => allocation.id)
    );
    const processoTravado = (id: string) =>
      bloqueio.processosFinalizados.has(id) || bloqueio.processosExcluidos.has(id);
    const reaberturas = await carregarReaberturas(transaction, snapshot.processos.map(p => p.id));
    // Cópia antiga do tablet tentando finalizar de novo um processo que o Master reabriu.
    const finalizacaoAntiga = (process: (typeof snapshot.processos)[number]) => {
      const reaberto = reaberturas.get(process.id);
      return !!reaberto && process.status === 'FINALIZADO' &&
        (!process.finalizado_em || new Date(process.finalizado_em).getTime() <= reaberto.getTime());
    };
    const ignorados = new Set(snapshot.processos.filter(finalizacaoAntiga).map(p => p.id));

    for (const process of snapshot.processos) {
      const data = {
        numeroProcesso: process.numero_processo,
        cliente: process.cliente_id,
        cacamba: process.cacamba,
        material: process.material,
        pesoKg: process.peso_kg,
        rua: process.rua,
        molhado: process.molhado,
        status: process.status,
        criadoEm: new Date(process.criado_em),
        finalizadoEm: process.finalizado_em ? new Date(process.finalizado_em) : null,
        tempoExecucaoMs: BigInt(Math.round(process.tempo_execucao_ms ?? 0)),
        execucaoIniciadaEm: process.execucao_iniciada_em ? new Date(process.execucao_iniciada_em) : null,
        pausadoEm: process.pausado_em ? new Date(process.pausado_em) : null,
        // Só grava o galpão quando o aparelho enviou (versões antigas do app não enviam).
        ...(process.galpao !== undefined ? { galpao: process.galpao } : {}),
        atualizadoPor: actor,
      };
      const previous = processoAntes.get(process.id) ?? null;
      const changedFields = Object.entries(data)
        .filter(([field, value]) => field !== 'atualizadoPor' && (!previous || !valuesEqual(previous[field as keyof typeof previous], value)))
        .map(([field]) => field);
      const conferir = process.versao !== undefined;

      // Nada mudou em relação ao banco: só confirma a versão atual.
      if (previous && changedFields.length === 0) {
        versoes.processos[process.id] = previous.updatedAt.toISOString();
        continue;
      }
      if (processoTravado(process.id) || ignorados.has(process.id)) {
        if (conferir) conflitos.processos.push(process.id);
        continue;
      }

      if (!conferir) {
        await transaction.processoOperacional.upsert({
          where: { id: process.id },
          create: { id: process.id, ...data },
          update: data,
        });
      } else if (previous) {
        if (process.versao !== previous.updatedAt.toISOString()) {
          conflitos.processos.push(process.id);
          continue;
        }
        const agora = new Date();
        // Só grava se ninguém gravou entre a leitura e agora (troca atômica).
        const gravado = await transaction.processoOperacional.updateMany({
          where: { id: process.id, updatedAt: previous.updatedAt },
          data: { ...data, updatedAt: agora },
        });
        if (gravado.count === 0) {
          conflitos.processos.push(process.id);
          continue;
        }
        versoes.processos[process.id] = agora.toISOString();
      } else {
        const criado = await transaction.processoOperacional.create({ data: { id: process.id, ...data } });
        versoes.processos[process.id] = criado.updatedAt.toISOString();
      }
      await writeOperationalAudit(
        transaction,
        'ProcessoOperacional',
        process.id,
        actor,
        previous as unknown as Record<string, unknown> | null,
        data,
        previous ? changedFields : Object.keys(data).filter(field => field !== 'atualizadoPor')
      );
    }

    for (const allocation of snapshot.alocacoes) {
      const data = {
        processoId: allocation.processo_id,
        colaboradorNome: allocation.operador_nome,
        funcao: roleFromName(allocation.operador_nome),
        inicio: new Date(allocation.data_hora_inicio),
        fim: allocation.data_hora_fim ? new Date(allocation.data_hora_fim) : null,
        descontoAlmocoMin: allocation.desconto_almoco_min,
        status: allocation.status,
        motivoParada: allocation.motivo_parada ?? null,
      };
      const previous = sessaoAntes.get(allocation.id) ?? null;
      const changedFields = Object.entries(data)
        .filter(([field, value]) => !previous || !valuesEqual(previous[field as keyof typeof previous], value))
        .map(([field]) => field);
      const conferir = allocation.versao !== undefined;

      if (previous && changedFields.length === 0) {
        versoes.alocacoes[allocation.id] = previous.updatedAt.toISOString();
        continue;
      }
      if (processoTravado(allocation.processo_id) || bloqueio.sessoesExcluidas.has(allocation.id)) {
        if (conferir) conflitos.alocacoes.push(allocation.id);
        continue;
      }

      if (!conferir) {
        await transaction.sessaoOperador.upsert({
          where: { id: allocation.id },
          create: { id: allocation.id, ...data },
          update: data,
        });
      } else if (previous) {
        if (allocation.versao !== previous.updatedAt.toISOString()) {
          conflitos.alocacoes.push(allocation.id);
          continue;
        }
        const agora = new Date();
        const gravado = await transaction.sessaoOperador.updateMany({
          where: { id: allocation.id, updatedAt: previous.updatedAt },
          data: { ...data, updatedAt: agora },
        });
        if (gravado.count === 0) {
          conflitos.alocacoes.push(allocation.id);
          continue;
        }
        versoes.alocacoes[allocation.id] = agora.toISOString();
      } else {
        const criada = await transaction.sessaoOperador.create({ data: { id: allocation.id, ...data } });
        versoes.alocacoes[allocation.id] = criada.updatedAt.toISOString();
      }
      await writeOperationalAudit(
        transaction,
        'SessaoOperador',
        allocation.id,
        actor,
        previous as unknown as Record<string, unknown> | null,
        data,
        changedFields
      );
    }
  }, { maxWait: 15000, timeout: 60000 });

  res.json({
    savedProcesses: snapshot.processos.length - conflitos.processos.length,
    savedSessions: snapshot.alocacoes.length - conflitos.alocacoes.length,
    versoes,
    conflitos,
  });
}

export async function getOperationalReport(req: Request, res: Response) {
  const query = reportQuerySchema.parse(req.query);
  const where: Prisma.ProcessoOperacionalWhereInput = {};
  if (query.rua) where.rua = query.rua;
  if (query.from || query.to) {
    where.criadoEm = {
      ...(query.from ? { gte: new Date(query.from) } : {}),
      ...(query.to ? { lte: new Date(query.to) } : {}),
    };
  }

  const processes = await prisma.processoOperacional.findMany({
    where,
    include: { sessoes: true, _count: { select: { evidencias: true } } },
    orderBy: { criadoEm: 'desc' },
  });
  const now = new Date();
  const collaboratorTotals = new Map<string, { funcao: string; minutos: number; processos: Set<string> }>();

  const items = processes.map(process => {
    const executionMs = Number(process.tempoExecucaoMs) + (
      process.status === 'EM_ANDAMENTO' && process.execucaoIniciadaEm
        ? Math.max(0, now.getTime() - process.execucaoIniciadaEm.getTime())
        : 0
    );
    let totalHhMinutes = 0;
    const collaborators = new Map<string, { funcao: string; minutos: number; motivos: Set<string> }>();

    for (const session of process.sessoes) {
      const minutes = asMinutes(session.inicio, session.fim ?? now, session.descontoAlmocoMin);
      totalHhMinutes += minutes;
      const current = collaborators.get(session.colaboradorNome) ?? {
        funcao: session.funcao,
        minutos: 0,
        motivos: new Set<string>(),
      };
      current.minutos += minutes;
      if (session.motivoParada) current.motivos.add(session.motivoParada);
      collaborators.set(session.colaboradorNome, current);

      const overall = collaboratorTotals.get(session.colaboradorNome) ?? {
        funcao: session.funcao,
        minutos: 0,
        processos: new Set<string>(),
      };
      overall.minutos += minutes;
      overall.processos.add(process.id);
      collaboratorTotals.set(session.colaboradorNome, overall);
    }

    return {
      processo: {
        id: process.id,
        numero_processo: process.numeroProcesso,
        cliente: process.cliente,
        cacamba: process.cacamba,
        material: process.material,
        peso_kg: process.pesoKg,
        rua: process.rua,
        molhado: process.molhado,
        status: process.status,
        iniciado_em: process.criadoEm.toISOString(),
        finalizado_em: process.finalizadoEm?.toISOString() ?? null,
      },
      tempo_execucao_rua_min: Math.round(executionMs / 60000),
      total_hh_min: Math.round(totalHhMinutes),
      total_hh_formatado: `${Math.floor(totalHhMinutes / 60)}h ${String(Math.round(totalHhMinutes % 60)).padStart(2, '0')}m`,
      produtividade_kg_por_hh: totalHhMinutes > 0 ? Number((process.pesoKg / (totalHhMinutes / 60)).toFixed(2)) : 0,
      evidencias: process._count.evidencias,
      colaboradores: Array.from(collaborators, ([nome, summary]) => ({
        nome,
        funcao: summary.funcao,
        minutos: Math.round(summary.minutos),
        motivos_parada: Array.from(summary.motivos),
      })).sort((a, b) => b.minutos - a.minutos),
    };
  });

  const totalHhMinutes = items.reduce((total, item) => total + item.total_hh_min, 0);
  const totalKg = items.reduce((total, item) => total + item.processo.peso_kg, 0);
  res.json({
    filtros: { rua: query.rua ?? null, from: query.from ?? null, to: query.to ?? null },
    resumo: {
      processos: items.length,
      colaboradores: collaboratorTotals.size,
      peso_kg: totalKg,
      total_hh_min: totalHhMinutes,
      produtividade_kg_por_hh: totalHhMinutes > 0 ? Number((totalKg / (totalHhMinutes / 60)).toFixed(2)) : 0,
    },
    por_funcao: ['Operador', 'Empilhadeirista', 'Tratorista'].map(funcao => {
      const people = Array.from(collaboratorTotals.entries()).filter(([, value]) => value.funcao === funcao);
      return {
        funcao,
        colaboradores: people.length,
        minutos_trabalhados: Math.round(people.reduce((total, [, value]) => total + value.minutos, 0)),
      };
    }),
    colaboradores: Array.from(collaboratorTotals, ([nome, value]) => ({
      nome,
      funcao: value.funcao,
      minutos_trabalhados: Math.round(value.minutos),
      processos: value.processos.size,
    })).sort((a, b) => b.minutos_trabalhados - a.minutos_trabalhados),
    processos: items,
  });
}

export async function listOperationalEvidence(req: Request, res: Response) {
  const query = evidenceQuerySchema.parse(req.query);
  const ids = (query.ids ?? '').split(',').map(id => id.trim()).filter(Boolean).slice(0, 100);
  if (!query.processoId && !query.rua && ids.length === 0) {
    res.status(400).json({ error: 'Informe o processo ou a rua para consultar evidências.' });
    return;
  }

  const midia = query.midia ?? 'foto';
  const where = {
    ...(ids.length > 0
      ? { id: { in: ids } }
      : query.processoId
        ? { processoId: query.processoId }
        : { processoId: null, rua: query.rua }),
    ...(midia === 'foto' ? { NOT: { mimeType: { startsWith: 'video/' } } } : {}),
    ...(midia === 'video' ? { mimeType: { startsWith: 'video/' } } : {}),
  };
  // Primeiro só os dados (sem o arquivo); a imagem é lida só para as fotos.
  const itens = await prisma.evidenciaOperacional.findMany({
    where,
    select: { id: true, processoId: true, rua: true, categoria: true, observacao: true, mimeType: true, localizacao: true, capturadaEm: true },
    orderBy: { capturadaEm: 'desc' },
  });
  const idsFotos = itens.filter(i => !i.mimeType.startsWith('video/')).map(i => i.id);
  const imagens = idsFotos.length
    ? await prisma.evidenciaOperacional.findMany({ where: { id: { in: idsFotos } }, select: { id: true, imagem: true } })
    : [];
  const porId = new Map(imagens.map(i => [i.id, i.imagem]));
  res.json(itens.map(item => {
    const video = item.mimeType.startsWith('video/');
    const bytes = porId.get(item.id);
    return {
      id: item.id,
      processoId: item.processoId,
      rua: item.rua,
      categoria: item.categoria,
      observacao: item.observacao,
      tipo: video ? 'video' : 'foto',
      mimeType: item.mimeType,
      dataUrl: !video && bytes ? `data:${item.mimeType};base64,${Buffer.from(bytes).toString('base64')}` : null,
      localizacao: item.localizacao,
      capturadaEm: item.capturadaEm.toISOString(),
    };
  }));
}

/**
 * Foto/vídeo já excluído (na aba Fotos e Vídeos ou no processo) não volta: o celular que ainda
 * guarda uma cópia antiga no navegador tentaria reenviar. 410 = "foi excluída, apague a cópia".
 */
export const MSG_MIDIA_EXCLUIDA = 'Esta foto/vídeo foi excluída e não volta mais.';
async function midiaJaExcluida(id: string) {
  const log = await prisma.auditLog.findFirst({ where: { entidade: 'EvidenciaOperacional', entidadeId: id, acao: 'DELETE' }, select: { id: true } });
  return !!log;
}

/** Recebe o vídeo cru (corpo binário) e os dados pela query string. */
export async function saveOperationalVideo(req: Request, res: Response) {
  const input = videoQuerySchema.parse(req.query);
  const tipo = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (!TIPOS_VIDEO.includes(tipo)) {
    res.status(400).json({ error: 'Formato de vídeo não aceito. Use MP4, MOV ou WebM.' });
    return;
  }
  if (await midiaJaExcluida(input.id)) {
    res.status(410).json({ error: MSG_MIDIA_EXCLUIDA, excluida: true });
    return;
  }
  const corpo = req.body;
  if (!Buffer.isBuffer(corpo) || corpo.byteLength === 0) {
    res.status(400).json({ error: 'Vídeo vazio.' });
    return;
  }
  const dados = {
    processoId: input.processoId,
    rua: input.rua,
    categoria: input.categoria,
    observacao: input.observacao,
    imagem: corpo,
    mimeType: tipo,
    localizacao: input.localizacao,
    capturadaEm: new Date(input.capturadaEm),
  };
  await prisma.evidenciaOperacional.upsert({ where: { id: input.id }, create: { id: input.id, ...dados }, update: dados });
  res.status(201).json({ id: input.id, saved: true });
}

/** Devolve o arquivo (vídeo ou foto) para tocar/abrir direto no navegador. */
export async function getOperationalEvidenceFile(req: Request, res: Response) {
  const id = z.string().min(1).max(100).parse(req.params.id);
  const item = await prisma.evidenciaOperacional.findUnique({ where: { id }, select: { imagem: true, mimeType: true } });
  if (!item) {
    res.status(404).json({ error: 'Evidência não encontrada.' });
    return;
  }
  const bytes = Buffer.from(item.imagem);
  const total = bytes.byteLength;
  res.setHeader('Content-Type', item.mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  // Celular (principalmente iPhone) pede o vídeo em pedaços (Range).
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  if (range && (range[1] || range[2])) {
    const inicio = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2]));
    const fim = range[1] && range[2] ? Math.min(Number(range[2]), total - 1) : total - 1;
    if (inicio >= total || inicio > fim) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${inicio}-${fim}/${total}`);
    res.setHeader('Content-Length', String(fim - inicio + 1));
    res.end(bytes.subarray(inicio, fim + 1));
    return;
  }
  res.setHeader('Content-Length', String(total));
  res.end(bytes);
}

export async function saveOperationalEvidence(req: Request, res: Response) {
  const input = evidenceSchema.parse(req.body);
  if (await midiaJaExcluida(input.id)) {
    res.status(410).json({ error: MSG_MIDIA_EXCLUIDA, excluida: true });
    return;
  }
  const match = input.dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) {
    res.status(400).json({ error: 'A imagem deve ser JPEG, PNG ou WebP em formato válido.' });
    return;
  }

  const mimeType = `image/${match[1]}`;
  const image = Buffer.from(match[2], 'base64');
  if (image.byteLength > 4 * 1024 * 1024) {
    res.status(413).json({ error: 'A foto excede o limite de 4 MB.' });
    return;
  }

  await prisma.evidenciaOperacional.upsert({
    where: { id: input.id },
    create: {
      id: input.id,
      processoId: input.processoId,
      rua: input.rua,
      categoria: input.categoria,
      observacao: input.observacao,
      imagem: image,
      mimeType,
      localizacao: input.localizacao,
      capturadaEm: new Date(input.capturadaEm),
    },
    update: {
      processoId: input.processoId,
      rua: input.rua,
      categoria: input.categoria,
      observacao: input.observacao,
      imagem: image,
      mimeType,
      localizacao: input.localizacao,
      capturadaEm: new Date(input.capturadaEm),
    },
  });
  res.status(201).json({ id: input.id, saved: true });
}

export async function deleteOperationalEvidence(req: Request, res: Response) {
  const id = z.string().min(1).max(100).parse(req.params.id);
  const evidence = await prisma.evidenciaOperacional.findUnique({ where: { id } });
  if (!evidence) {
    res.status(404).json({ error: 'Evidência não encontrada.' });
    return;
  }

  await prisma.$transaction([
    prisma.auditLog.create({
      data: {
        entidade: 'EvidenciaOperacional',
        entidadeId: id,
        acao: 'DELETE',
        payload: JSON.stringify({ rua: evidence.rua, processoId: evidence.processoId, categoria: evidence.categoria }),
        autor: req.authUser?.usuario ?? 'SISTEMA',
      },
    }),
    prisma.evidenciaOperacional.delete({ where: { id } }),
  ]);
  res.status(204).end();
}
