/**
 * Dados de teste — rota isolada.
 *
 * Convenção: todo processo de teste tem o Nº Processo começando com "TESTE"
 * (ex.: TESTE-01). Assim dá para testar à vontade e apagar tudo depois
 * sem risco de tocar em dado real.
 *
 *   GET    /api/dados-teste  → quanto existe (qualquer usuário logado)
 *   DELETE /api/dados-teste  → apaga processos TESTE*, suas sessões e fotos (somente Master)
 *
 * A exclusão fica registrada no AuditLog.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireRole } from '../middleware/auth.js';
import { registrarExclusao } from '../lib/protecaoSincronizacao.js';

const router = Router();

/** Encaminha erros de rotas async para o tratador global (Express 4 não faz isso sozinho). */
const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const FILTRO_TESTE = { numeroProcesso: { startsWith: 'TESTE', mode: 'insensitive' as const } };

async function resumo() {
  const processos = await prisma.processoOperacional.findMany({
    where: FILTRO_TESTE,
    select: { id: true, numeroProcesso: true, rua: true },
  });
  const ids = processos.map(p => p.id);
  const [sessoes, evidencias] = await Promise.all([
    prisma.sessaoOperador.count({ where: { processoId: { in: ids } } }),
    prisma.evidenciaOperacional.count({ where: { processoId: { in: ids } } }),
  ]);
  return { processos, sessoes, evidencias };
}

router.get('/', seguro(async (_req: Request, res: Response) => {
  const r = await resumo();
  res.json({ processos: r.processos.length, sessoes: r.sessoes, evidencias: r.evidencias, lista: r.processos });
}));

router.delete('/', requireRole('Master'), seguro(async (req: Request, res: Response) => {
  const r = await resumo();
  const ids = r.processos.map(p => p.id);
  if (ids.length === 0) {
    res.json({ apagados: { processos: 0, sessoes: 0, evidencias: 0 }, ids: [] });
    return;
  }

  await prisma.$transaction([
    prisma.evidenciaOperacional.deleteMany({ where: { processoId: { in: ids } } }),
    prisma.sessaoOperador.deleteMany({ where: { processoId: { in: ids } } }),
    prisma.processoOperacional.deleteMany({ where: { id: { in: ids } } }),
    // Lápides: impedem que a cópia de algum tablet recrie os testes apagados.
    ...r.processos.map(p => registrarExclusao(prisma, 'ProcessoOperacional', p.id, req.authUser?.usuario ?? 'SISTEMA', p)),
    prisma.auditLog.create({
      data: {
        entidade: 'DadosTeste',
        entidadeId: 'TESTE*',
        acao: 'HARD_DELETE',
        payload: JSON.stringify({ processos: r.processos, sessoes: r.sessoes, evidencias: r.evidencias }),
        autor: req.authUser?.usuario ?? 'SISTEMA',
      },
    }),
  ]);

  res.json({ apagados: { processos: ids.length, sessoes: r.sessoes, evidencias: r.evidencias }, ids });
}));

export default router;
