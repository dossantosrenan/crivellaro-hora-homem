import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

const ruaSchema = z.object({
  codigo: z.string().trim().min(1, 'Código é obrigatório'),
  nome: z.string().trim().min(2, 'Nome é obrigatório'),
  setor: z.string().trim().min(2, 'Setor é obrigatório'),
});

const maquinaSchema = z.object({
  codigo: z.string().trim().min(1, 'Código é obrigatório'),
  nome: z.string().trim().min(2, 'Nome é obrigatório'),
  tipo: z.string().trim().min(2, 'Tipo é obrigatório'),
});

const colaboradorSchema = z.object({
  matricula: z.string().trim().min(2, 'Matrícula é obrigatória'),
  nome: z.string().trim().min(2, 'Nome é obrigatório'),
  cargo: z.string().trim().min(2, 'Cargo é obrigatório'),
  turno: z.enum(['MANHA', 'TARDE', 'NOITE']),
});

const atividadeSchema = z.object({
  codigo: z.string().trim().min(1, 'Código é obrigatório'),
  nome: z.string().trim().min(2, 'Nome é obrigatório'),
  unidadeMedida: z.enum(['KG', 'UNID']),
  metaPorHH: z.number().positive('Meta por HH deve ser positiva'),
});

async function registrarAudit(
  entidade: string,
  entidadeId: string,
  acao: string,
  payload: unknown
) {
  await prisma.auditLog.create({
    data: {
      entidade,
      entidadeId,
      acao,
      payload: JSON.stringify(payload),
    },
  });
}

// --- RUAS ---
export const listarRuas = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const incluirInativos = req.query.incluirInativos === 'true';
    const ruas = await prisma.rua.findMany({
      where: incluirInativos ? undefined : { ativo: true },
      orderBy: { codigo: 'asc' },
    });
    res.json(ruas);
  } catch (err) {
    next(err);
  }
};

export const criarRua = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = ruaSchema.parse(req.body);
    const rua = await prisma.rua.create({ data });
    await registrarAudit('Rua', rua.id, 'CREATE', data);
    res.status(201).json(rua);
  } catch (err) {
    next(err);
  }
};

export const atualizarRua = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = ruaSchema.partial().parse(req.body);
    const rua = await prisma.rua.update({
      where: { id: String(req.params.id) },
      data,
    });
    await registrarAudit('Rua', rua.id, 'UPDATE', data);
    res.json(rua);
  } catch (err) {
    next(err);
  }
};

export const excluirRua = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rua = await prisma.rua.update({
      where: { id: String(req.params.id) },
      data: { ativo: false },
    });
    await registrarAudit('Rua', rua.id, 'SOFT_DELETE', { ativo: false });
    res.json({ message: 'Rua desativada com sucesso (Soft-Delete)', rua });
  } catch (err) {
    next(err);
  }
};

// --- MÁQUINAS ---
export const listarMaquinas = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const incluirInativos = req.query.incluirInativos === 'true';
    const maquinas = await prisma.maquina.findMany({
      where: incluirInativos ? undefined : { ativo: true },
      orderBy: { codigo: 'asc' },
    });
    res.json(maquinas);
  } catch (err) {
    next(err);
  }
};

export const criarMaquina = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = maquinaSchema.parse(req.body);
    const maquina = await prisma.maquina.create({ data });
    await registrarAudit('Maquina', maquina.id, 'CREATE', data);
    res.status(201).json(maquina);
  } catch (err) {
    next(err);
  }
};

export const atualizarMaquina = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = maquinaSchema.partial().parse(req.body);
    const maquina = await prisma.maquina.update({
      where: { id: String(req.params.id) },
      data,
    });
    await registrarAudit('Maquina', maquina.id, 'UPDATE', data);
    res.json(maquina);
  } catch (err) {
    next(err);
  }
};

export const excluirMaquina = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const maquina = await prisma.maquina.update({
      where: { id: String(req.params.id) },
      data: { ativo: false },
    });
    await registrarAudit('Maquina', maquina.id, 'SOFT_DELETE', { ativo: false });
    res.json({ message: 'Máquina desativada com sucesso (Soft-Delete)', maquina });
  } catch (err) {
    next(err);
  }
};

// --- COLABORADORES ---
export const listarColaboradores = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const incluirInativos = req.query.incluirInativos === 'true';
    const colaboradores = await prisma.colaborador.findMany({
      where: incluirInativos ? undefined : { ativo: true },
      orderBy: { nome: 'asc' },
    });
    res.json(colaboradores);
  } catch (err) {
    next(err);
  }
};

export const criarColaborador = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = colaboradorSchema.parse(req.body);
    const colaborador = await prisma.colaborador.create({ data });
    await registrarAudit('Colaborador', colaborador.id, 'CREATE', data);
    res.status(201).json(colaborador);
  } catch (err) {
    next(err);
  }
};

export const atualizarColaborador = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = colaboradorSchema.partial().parse(req.body);
    const colaborador = await prisma.colaborador.update({
      where: { id: String(req.params.id) },
      data,
    });
    await registrarAudit('Colaborador', colaborador.id, 'UPDATE', data);
    res.json(colaborador);
  } catch (err) {
    next(err);
  }
};

export const excluirColaborador = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const colaborador = await prisma.colaborador.update({
      where: { id: String(req.params.id) },
      data: { ativo: false },
    });
    await registrarAudit('Colaborador', colaborador.id, 'SOFT_DELETE', { ativo: false });
    res.json({ message: 'Colaborador desativado com sucesso (Soft-Delete)', colaborador });
  } catch (err) {
    next(err);
  }
};

// --- ATIVIDADES ---
export const listarAtividades = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const incluirInativos = req.query.incluirInativos === 'true';
    const atividades = await prisma.atividade.findMany({
      where: incluirInativos ? undefined : { ativo: true },
      orderBy: { codigo: 'asc' },
    });
    res.json(atividades);
  } catch (err) {
    next(err);
  }
};

export const criarAtividade = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = atividadeSchema.parse(req.body);
    const atividade = await prisma.atividade.create({ data });
    await registrarAudit('Atividade', atividade.id, 'CREATE', data);
    res.status(201).json(atividade);
  } catch (err) {
    next(err);
  }
};

export const atualizarAtividade = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = atividadeSchema.partial().parse(req.body);
    const atividade = await prisma.atividade.update({
      where: { id: String(req.params.id) },
      data,
    });
    await registrarAudit('Atividade', atividade.id, 'UPDATE', data);
    res.json(atividade);
  } catch (err) {
    next(err);
  }
};

export const excluirAtividade = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const atividade = await prisma.atividade.update({
      where: { id: String(req.params.id) },
      data: { ativo: false },
    });
    await registrarAudit('Atividade', atividade.id, 'SOFT_DELETE', { ativo: false });
    res.json({ message: 'Atividade desativada com sucesso (Soft-Delete)', atividade });
  } catch (err) {
    next(err);
  }
};
