/**
 * Monte & Umidade — registro de processos e pesagem para auditoria.
 *
 *   GET    /api/operations/monte-umidade?mes=AAAA-MM&tipo=MONTE|UMIDADE → registros do mês (padrão: mês atual)
 *   POST   /api/operations/monte-umidade              → novo registro (qualquer perfil logado)
 *   PUT    /api/operations/monte-umidade/:id          → edita (Master: qualquer registro;
 *                                                       demais: só os que ele mesmo lançou)
 *   DELETE /api/operations/monte-umidade/:id          → exclui (somente Master)
 *
 * Fica dentro de /api/operations para que o apontador (perfil de campo) possa usar.
 * Toda criação/edição/exclusão fica registrada no AuditLog.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

const router = Router();

const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const ENTIDADE = 'MonteUmidade';
const iso = z.string().datetime();
const nomeOpcional = z.string().trim().max(160).nullable().optional().transform(v => (v ? v : null));

const TIPOS = ['MONTE', 'UMIDADE'] as const;

const registroSchema = z.object({
  /** Processo: Monte ou Umidade (cada um tem a sua aba). */
  tipo: z.enum(TIPOS).default('MONTE'),
  cliente: z.string().trim().min(2, 'Informe o cliente.').max(160),
  numeroProcesso: z.string().trim().min(1, 'Informe o nº do processo.').max(100),
  cacamba: z.string().trim().min(1, 'Informe a caçamba.').max(100),
  material: z.string().trim().min(1, 'Informe o material.').max(100),
  pesoKg: z.number().nonnegative().max(1_000_000),
  rua: z.string().trim().max(40).default(''),
  molhado: z.boolean(),
  /** Um ou mais operadores (botão "Adicionar operador"). */
  operadores: z.array(z.string().trim().max(160)).max(30).optional(),
  // Formato antigo (2 campos fixos) — ainda aceito.
  operador1: nomeOpcional,
  operador2: nomeOpcional,
  inicio: iso,
  fim: iso.nullable().optional(),
  almocoMin: z.number().int().min(0).max(24 * 60).default(0),
  galpao: z.enum(['G1', 'G2', 'G3', 'G4']).nullable().optional(),
  observacao: z.string().trim().max(500).nullable().optional(),
});

type Registro = z.infer<typeof registroSchema>;

function validarHorarios(r: Registro): string | null {
  const ini = new Date(r.inicio).getTime();
  const agora = Date.now() + 5 * 60_000;
  if (ini > agora) return 'Não é possível lançar horários no futuro.';
  if (r.fim) {
    const fim = new Date(r.fim).getTime();
    if (!(fim > ini)) return 'O fim precisa ser depois do início.';
    if (fim > agora) return 'Não é possível lançar horários no futuro.';
    if (r.almocoMin * 60_000 >= fim - ini) return 'O almoço não pode ser maior que o tempo do processo.';
  }
  return null;
}

/** Junta operadores (novo + antigo), sem vazios e sem repetir. */
function listaOperadores(r: Registro): string[] {
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const n of [...(r.operadores ?? []), r.operador1, r.operador2]) {
    const nome = (n ?? '').replace(/\s+/g, ' ').trim();
    if (!nome || vistos.has(nome.toLowerCase())) continue;
    vistos.add(nome.toLowerCase());
    lista.push(nome);
  }
  return lista;
}

const dados = (r: Registro) => ({
  tipo: r.tipo,
  cliente: r.cliente,
  numeroProcesso: r.numeroProcesso,
  cacamba: r.cacamba,
  material: r.material,
  pesoKg: r.pesoKg,
  rua: r.rua ?? '',
  molhado: r.molhado,
  operadores: listaOperadores(r),
  operador1: listaOperadores(r)[0] ?? null,
  operador2: listaOperadores(r)[1] ?? null,
  inicio: new Date(r.inicio),
  fim: r.fim ? new Date(r.fim) : null,
  almocoMin: r.almocoMin ?? 0,
  galpao: r.galpao ?? null,
  observacao: r.observacao || null,
});

function intervaloDoMes(mes?: unknown): { de: Date; ate: Date } {
  const m = typeof mes === 'string' && /^\d{4}-\d{2}$/.test(mes) ? mes : null;
  const agora = new Date();
  const ano = m ? Number(m.slice(0, 4)) : agora.getFullYear();
  const mesIdx = m ? Number(m.slice(5, 7)) - 1 : agora.getMonth();
  // Margem de 1 dia em cada lado por causa do fuso (Brasil -03:00); o front filtra pelo mês local.
  return { de: new Date(Date.UTC(ano, mesIdx, 1) - 86_400_000), ate: new Date(Date.UTC(ano, mesIdx + 1, 1) + 86_400_000) };
}

router.get('/', seguro(async (req, res) => {
  const { de, ate } = intervaloDoMes(req.query.mes);
  const registros = await prisma.monteUmidade.findMany({
    where: {
      inicio: { gte: de, lt: ate },
      ...(TIPOS.includes(req.query.tipo as (typeof TIPOS)[number]) ? { tipo: String(req.query.tipo) } : {}),
    },
    orderBy: [{ inicio: 'asc' }, { createdAt: 'asc' }],
    take: 2000,
  });
  res.json(registros);
}));

router.post('/', seguro(async (req, res) => {
  const r = registroSchema.parse(req.body);
  const erro = validarHorarios(r);
  if (erro) { res.status(400).json({ error: erro }); return; }
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  const criado = await prisma.monteUmidade.create({ data: { ...dados(r), criadoPor: autor } });
  await prisma.auditLog.create({ data: { entidade: ENTIDADE, entidadeId: criado.id, acao: 'CREATE', autor, payload: JSON.stringify(criado) } });
  res.status(201).json(criado);
}));

router.put('/:id', seguro(async (req, res) => {
  const atual = await prisma.monteUmidade.findUnique({ where: { id: String(req.params.id) } });
  if (!atual) { res.status(404).json({ error: 'Registro não encontrado.' }); return; }
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  const master = req.authUser?.perfil === 'Master';
  if (!master && atual.criadoPor !== autor) {
    res.status(403).json({ error: 'Só o Master pode editar registros lançados por outra pessoa.' }); return;
  }
  const r = registroSchema.parse(req.body);
  const erro = validarHorarios(r);
  if (erro) { res.status(400).json({ error: erro }); return; }
  const salvo = await prisma.monteUmidade.update({ where: { id: atual.id }, data: { ...dados(r), atualizadoPor: autor } });
  await prisma.auditLog.create({
    data: { entidade: ENTIDADE, entidadeId: atual.id, acao: 'UPDATE', autor, payload: JSON.stringify({ antes: atual, depois: salvo }) },
  });
  res.json(salvo);
}));

router.delete('/:id', seguro(async (req, res) => {
  if (req.authUser?.perfil !== 'Master') { res.status(403).json({ error: 'Só o Master pode excluir registros.' }); return; }
  const atual = await prisma.monteUmidade.findUnique({ where: { id: String(req.params.id) } });
  if (!atual) { res.status(404).json({ error: 'Registro não encontrado.' }); return; }
  const autor = req.authUser.usuario;
  await prisma.$transaction([
    prisma.monteUmidade.delete({ where: { id: atual.id } }),
    prisma.auditLog.create({ data: { entidade: ENTIDADE, entidadeId: atual.id, acao: 'DELETE', autor, payload: JSON.stringify(atual) } }),
  ]);
  res.status(204).end();
}));

export default router;
