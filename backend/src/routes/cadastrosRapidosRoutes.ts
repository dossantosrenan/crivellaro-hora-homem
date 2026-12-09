/**
 * Cadastros rápidos — para o pessoal do dia a dia (todos os perfis, inclusive apontador).
 *
 *   GET    /api/operations/cadastros-rapidos/clientes       → clientes novos cadastrados
 *   POST   /api/operations/cadastros-rapidos/clientes       → cadastra cliente (não repete)
 *   DELETE /api/operations/cadastros-rapidos/clientes/:id   → remove (somente Master)
 *   GET    /api/operations/cadastros-rapidos/materiais      → materiais novos cadastrados
 *   POST   /api/operations/cadastros-rapidos/materiais      → cadastra material (não repete)
 *   DELETE /api/operations/cadastros-rapidos/materiais/:id  → remove (somente Master)
 *   POST   /api/operations/cadastros-rapidos/colaboradores  → cadastra colaborador (não repete;
 *                                                             reativa se estava inativo)
 *
 *   GET    /api/operations/cadastros-rapidos/galpoes        → galpões / áreas (lista única de todos os aparelhos)
 *   POST   /api/operations/cadastros-rapidos/galpoes        → cadastra galpão / área (não repete)
 *
 * A lista de colaboradores continua vindo de GET /api/colaboradores.
 * Tudo fica registrado no AuditLog com quem cadastrou.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

const router = Router();

const seguro = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const espacos = (s: string) => s.replace(/\s+/g, ' ').trim();
const nomeSchema = z.object({ nome: z.string().transform(espacos).pipe(z.string().min(2, 'Nome muito curto.').max(120)) });

router.get('/clientes', seguro(async (_req, res) => {
  const lista = await prisma.clienteCadastro.findMany({ where: { ativo: true }, orderBy: { nome: 'asc' } });
  res.json(lista);
}));

router.post('/clientes', seguro(async (req, res) => {
  const nome = nomeSchema.parse(req.body).nome.toUpperCase().slice(0, 80);
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  const existente = await prisma.clienteCadastro.findUnique({ where: { nome } });
  if (existente) {
    const cliente = existente.ativo ? existente : await prisma.clienteCadastro.update({ where: { id: existente.id }, data: { ativo: true } });
    res.json({ ...cliente, jaExistia: existente.ativo });
    return;
  }
  const cliente = await prisma.clienteCadastro.create({ data: { nome, criadoPor: autor } });
  await prisma.auditLog.create({ data: { entidade: 'ClienteCadastro', entidadeId: cliente.id, acao: 'CREATE', autor, payload: JSON.stringify(cliente) } });
  res.status(201).json(cliente);
}));

router.delete('/clientes/:id', seguro(async (req, res) => {
  if (req.authUser?.perfil !== 'Master') { res.status(403).json({ error: 'Só o Master pode remover clientes.' }); return; }
  const cliente = await prisma.clienteCadastro.update({ where: { id: String(req.params.id) }, data: { ativo: false } });
  await prisma.auditLog.create({ data: { entidade: 'ClienteCadastro', entidadeId: cliente.id, acao: 'SOFT_DELETE', autor: req.authUser.usuario, payload: JSON.stringify(cliente) } });
  res.status(204).end();
}));

router.get('/materiais', seguro(async (_req, res) => {
  const lista = await prisma.materialCadastro.findMany({ where: { ativo: true }, orderBy: { nome: 'asc' } });
  res.json(lista);
}));

router.post('/materiais', seguro(async (req, res) => {
  const nome = nomeSchema.parse(req.body).nome.toUpperCase().slice(0, 100);
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  const existente = await prisma.materialCadastro.findUnique({ where: { nome } });
  if (existente) {
    const material = existente.ativo ? existente : await prisma.materialCadastro.update({ where: { id: existente.id }, data: { ativo: true } });
    res.json({ ...material, jaExistia: existente.ativo });
    return;
  }
  const material = await prisma.materialCadastro.create({ data: { nome, criadoPor: autor } });
  await prisma.auditLog.create({ data: { entidade: 'MaterialCadastro', entidadeId: material.id, acao: 'CREATE', autor, payload: JSON.stringify(material) } });
  res.status(201).json(material);
}));

router.delete('/materiais/:id', seguro(async (req, res) => {
  if (req.authUser?.perfil !== 'Master') { res.status(403).json({ error: 'Só o Master pode remover materiais.' }); return; }
  const material = await prisma.materialCadastro.update({ where: { id: String(req.params.id) }, data: { ativo: false } });
  await prisma.auditLog.create({ data: { entidade: 'MaterialCadastro', entidadeId: material.id, acao: 'SOFT_DELETE', autor: req.authUser.usuario, payload: JSON.stringify(material) } });
  res.status(204).end();
}));

router.post('/colaboradores', seguro(async (req, res) => {
  const nome = nomeSchema.parse(req.body).nome;
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  const existente = await prisma.colaborador.findFirst({ where: { nome: { equals: nome, mode: 'insensitive' } } });
  if (existente) {
    const colaborador = existente.ativo ? existente : await prisma.colaborador.update({ where: { id: existente.id }, data: { ativo: true } });
    res.json({ ...colaborador, jaExistia: existente.ativo });
    return;
  }
  const matricula = `COL-R-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const colaborador = await prisma.colaborador.create({ data: { nome, matricula, cargo: '', turno: '' } });
  await prisma.auditLog.create({ data: { entidade: 'Colaborador', entidadeId: colaborador.id, acao: 'CREATE', autor, payload: JSON.stringify(colaborador) } });
  res.status(201).json(colaborador);
}));

const galpaoSchema = z.object({
  nome: z.string().transform(espacos).pipe(z.string().min(1, 'Informe o nome do galpão.').max(20, 'Use no máximo 20 caracteres.')),
});

router.get('/galpoes', seguro(async (_req, res) => {
  const lista = await prisma.galpao.findMany({ where: { ativo: true }, orderBy: { createdAt: 'asc' } });
  res.json(lista);
}));

router.post('/galpoes', seguro(async (req, res) => {
  const nome = galpaoSchema.parse(req.body).nome;
  const autor = req.authUser?.usuario ?? 'SISTEMA';
  const existente = await prisma.galpao.findFirst({ where: { nome: { equals: nome, mode: 'insensitive' } } });
  if (existente) {
    const galpao = existente.ativo ? existente : await prisma.galpao.update({ where: { id: existente.id }, data: { ativo: true } });
    res.json({ ...galpao, jaExistia: existente.ativo });
    return;
  }
  const galpao = await prisma.galpao.create({ data: { nome, criadoPor: autor } });
  await prisma.auditLog.create({ data: { entidade: 'Galpao', entidadeId: galpao.id, acao: 'CREATE', autor, payload: JSON.stringify(galpao) } });
  res.status(201).json(galpao);
}));

export default router;
