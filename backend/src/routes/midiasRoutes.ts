/**
 * Aba "Fotos e Vídeos" (pedido do Renan, dez/2026): arquivo central de TODAS as fotos e vídeos
 * tirados dentro dos processos (Rua, Manual, Monte, Umidade), com os dados de cada processo.
 *
 * As fotos/vídeos continuam sendo tirados dentro de cada processo e ficam no banco (tabela
 * EvidenciaOperacional). Aqui só se lista — sem o arquivo; a imagem/vídeo é aberta pela rota
 * /api/operations/evidence/:id/arquivo — e se exclui pela rota que já existia
 * (DELETE /api/operations/evidence/:id, liberada para qualquer perfil).
 *
 *   GET /api/operations/midias?tipo=RUA|MANUAL|MONTE|UMIDADE&midia=foto|video&numero=&cacamba=
 *
 * Dono de cada mídia:
 *  - processoId → ProcessoOperacional (Rua; Manual quando tem AuditLog LANCAMENTO_MANUAL);
 *  - rua "MU-<id>" → execução do Monte/Umidade (pode ter várias caçambas);
 *  - rua "MANUAL <n>" sem processo → rascunho do Lançamento Manual ainda não lançado;
 *  - só a rua → foto da rua tirada sem processo aberto.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

const router = Router();
const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const querySchema = z.object({
  tipo: z.enum(['RUA', 'MANUAL', 'MONTE', 'UMIDADE']).optional().or(z.literal('').transform(() => undefined)),
  midia: z.enum(['foto', 'video']).optional().or(z.literal('').transform(() => undefined)),
  numero: z.string().max(100).optional(),
  cacamba: z.string().max(100).optional(),
});

type TipoProcesso = 'RUA' | 'MANUAL' | 'MONTE' | 'UMIDADE';
interface ProcessoResumo { numero: string; cacamba: string; cliente: string; material: string; pesoKg: number }

const texto = (v: string | undefined) => (v ?? '').trim().toLowerCase();

router.get('/', seguro(async (req, res) => {
  const q = querySchema.parse(req.query);

  const evidencias = await prisma.evidenciaOperacional.findMany({
    select: { id: true, processoId: true, rua: true, categoria: true, observacao: true, mimeType: true, localizacao: true, capturadaEm: true },
    orderBy: { capturadaEm: 'desc' },
    take: 5000,
  });

  // Tamanho de cada arquivo, sem ler o arquivo (para mostrar quanto espaço ocupa).
  const tamanhos = await prisma.$queryRaw<{ id: string; bytes: number }[]>`
    SELECT id, octet_length(imagem)::int AS bytes FROM "EvidenciaOperacional"`;
  const bytesPorId = new Map(tamanhos.map(t => [t.id, Number(t.bytes)]));

  const idsProcesso = [...new Set(evidencias.map(e => e.processoId).filter((v): v is string => !!v))];
  const idsExecucao = [...new Set(evidencias.filter(e => !e.processoId && e.rua.startsWith('MU-')).map(e => e.rua.slice(3)))];

  const [processos, manuais, execucoes] = await Promise.all([
    idsProcesso.length
      ? prisma.processoOperacional.findMany({
        where: { id: { in: idsProcesso } },
        select: { id: true, numeroProcesso: true, cacamba: true, cliente: true, material: true, pesoKg: true, rua: true, status: true, galpao: true, criadoEm: true, finalizadoEm: true },
      })
      : [],
    idsProcesso.length
      ? prisma.auditLog.findMany({ where: { entidade: 'ProcessoOperacional', acao: 'LANCAMENTO_MANUAL', entidadeId: { in: idsProcesso } }, select: { entidadeId: true } })
      : [],
    idsExecucao.length
      ? prisma.execucaoMonteUmidade.findMany({
        where: { id: { in: idsExecucao } },
        select: {
          id: true, tipo: true, inicio: true, fim: true, galpao: true,
          processos: { select: { numeroProcesso: true, cacamba: true, cliente: true, material: true, pesoKg: true, rua: true }, orderBy: { ordem: 'asc' } },
        },
      })
      : [],
  ]);
  const processoPorId = new Map(processos.map(p => [p.id, p]));
  const idsManuais = new Set(manuais.map(m => m.entidadeId));
  const execucaoPorId = new Map(execucoes.map(e => [e.id, e]));

  const itens = evidencias.map(e => {
    let tipo: TipoProcesso = 'RUA';
    let lista: ProcessoResumo[] = [];
    let rua = e.rua;
    let galpao: string | null = null;
    let situacao = 'Sem processo';
    let inicio: string | null = null;
    let fim: string | null = null;

    const p = e.processoId ? processoPorId.get(e.processoId) : undefined;
    if (p) {
      tipo = idsManuais.has(p.id) ? 'MANUAL' : 'RUA';
      lista = [{ numero: p.numeroProcesso, cacamba: p.cacamba, cliente: p.cliente, material: p.material, pesoKg: p.pesoKg }];
      rua = /^MANUAL\b/i.test(p.rua) ? '' : p.rua;
      galpao = p.galpao;
      situacao = p.status === 'FINALIZADO' ? 'Finalizado' : 'Em execução';
      inicio = p.criadoEm.toISOString();
      fim = p.finalizadoEm?.toISOString() ?? null;
    } else if (e.rua.startsWith('MU-')) {
      const x = execucaoPorId.get(e.rua.slice(3));
      tipo = x?.tipo === 'UMIDADE' ? 'UMIDADE' : 'MONTE';
      if (x) {
        lista = x.processos.map(m => ({ numero: m.numeroProcesso, cacamba: m.cacamba, cliente: m.cliente, material: m.material, pesoKg: m.pesoKg }));
        rua = x.processos.map(m => m.rua).filter(Boolean)[0] ?? '';
        galpao = x.galpao;
        situacao = x.fim ? 'Finalizado' : 'Em execução';
        inicio = x.inicio.toISOString();
        fim = x.fim?.toISOString() ?? null;
      } else {
        rua = '';
        situacao = 'Execução excluída';
      }
    } else if (/^MANUAL\b/i.test(e.rua)) {
      tipo = 'MANUAL';
      rua = '';
      situacao = 'Lançamento ainda não enviado';
    }

    const video = e.mimeType.startsWith('video/');
    return {
      id: e.id,
      midia: video ? 'video' as const : 'foto' as const,
      mimeType: e.mimeType,
      bytes: bytesPorId.get(e.id) ?? 0,
      categoria: e.categoria,
      observacao: e.observacao,
      localizacao: e.localizacao,
      capturadaEm: e.capturadaEm.toISOString(),
      tipo,
      processoId: e.processoId,
      rua,
      galpao,
      situacao,
      inicio,
      fim,
      processos: lista,
    };
  });

  // Espaço ocupado por tudo (antes dos filtros), para saber quanto dá para liberar.
  const geral = {
    fotos: itens.filter(i => i.midia === 'foto').length,
    videos: itens.filter(i => i.midia === 'video').length,
    bytes: itens.reduce((s, i) => s + i.bytes, 0),
  };

  const numero = texto(q.numero);
  const cacamba = texto(q.cacamba);
  const filtrados = itens.filter(i =>
    (!q.tipo || i.tipo === q.tipo) &&
    (!q.midia || i.midia === q.midia) &&
    (!numero || i.processos.some(p => p.numero.toLowerCase().includes(numero))) &&
    (!cacamba || i.processos.some(p => p.cacamba.toLowerCase().includes(cacamba))));

  const contagem = { RUA: 0, MANUAL: 0, MONTE: 0, UMIDADE: 0 } as Record<TipoProcesso, number>;
  for (const i of itens) contagem[i.tipo] += 1;

  res.json({ itens: filtrados, geral, contagem });
}));

export default router;
