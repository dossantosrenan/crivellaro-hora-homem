import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from '../middleware/auth.js';

const loginSchema = z.object({
  usuario: z.string().trim().min(1).max(80),
  senha: z.string().min(1).max(200),
});

const userSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  usuario: z.string().trim().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/),
  // Campo (Operador/Supervisor) usa celular: senha curta (mín. 6). Demais perfis: mín. 12.
  senha: z.string().min(6, 'A senha precisa de pelo menos 6 caracteres.').max(200).optional(),
  perfil: z.enum(['Master', 'Gerente', 'Supervisor', 'Operador', 'Auditoria']),
  ativo: z.boolean(),
});

const PERFIS_SENHA_CURTA = ['Operador', 'Supervisor'];
function validarTamanhoSenha(perfil: string, senha?: string) {
  if (senha && !PERFIS_SENHA_CURTA.includes(perfil) && senha.length < 12) {
    throw new z.ZodError([{ code: z.ZodIssueCode.custom, path: ['senha'], message: 'Para Master, Gerente e Auditoria a senha precisa de pelo menos 12 caracteres.' }]);
  }
}

function publicUser(user: { id: string; nome: string; usuario: string; perfil: string; ativo: boolean }) {
  return user;
}

export async function login(req: Request, res: Response) {
  const input = loginSchema.parse(req.body);
  const user = await prisma.usuarioSistema.findUnique({
    where: { usuario: input.usuario.toLowerCase() },
  });

  if (!user?.ativo || !(await bcrypt.compare(input.senha, user.senhaHash))) {
    res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    return;
  }

  await prisma.usuarioSistema.update({
    where: { id: user.id },
    data: { ultimoAcesso: new Date() },
  });
  res.cookie(SESSION_COOKIE, createSessionToken(user.id), sessionCookieOptions);
  res.json({
    user: publicUser({
      id: user.id,
      nome: user.nome,
      usuario: user.usuario,
      perfil: user.perfil,
      ativo: user.ativo,
    }),
  });
}

export function logout(_req: Request, res: Response) {
  res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions, maxAge: undefined });
  res.status(204).end();
}

export function currentSession(req: Request, res: Response) {
  res.json({ user: req.authUser });
}

export async function listUsers(_req: Request, res: Response) {
  const users = await prisma.usuarioSistema.findMany({
    select: { id: true, nome: true, usuario: true, perfil: true, ativo: true },
    orderBy: { nome: 'asc' },
  });
  res.json(users);
}

export async function createUser(req: Request, res: Response) {
  const input = userSchema.extend({ senha: z.string().min(6, 'A senha precisa de pelo menos 6 caracteres.').max(200) }).parse(req.body);
  validarTamanhoSenha(input.perfil, input.senha);
  const user = await prisma.usuarioSistema.create({
    data: {
      nome: input.nome,
      usuario: input.usuario.toLowerCase(),
      senhaHash: await bcrypt.hash(input.senha, 12),
      perfil: input.perfil,
      ativo: input.ativo,
    },
    select: { id: true, nome: true, usuario: true, perfil: true, ativo: true },
  });
  res.status(201).json(user);
}

/** Exclui um acesso. Bloqueia excluir a si mesmo e o último Master ativo. Fica no AuditLog. */
export async function deleteUser(req: Request, res: Response) {
  const userId = z.string().min(1).parse(req.params.id);
  if (userId === req.authUser?.id) {
    res.status(400).json({ error: 'Você não pode excluir o seu próprio acesso.' });
    return;
  }
  const alvo = await prisma.usuarioSistema.findUnique({
    where: { id: userId },
    select: { id: true, nome: true, usuario: true, perfil: true, ativo: true },
  });
  if (!alvo) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }
  if (alvo.perfil === 'Master') {
    const outrosMasters = await prisma.usuarioSistema.count({
      where: { perfil: 'Master', ativo: true, id: { not: alvo.id } },
    });
    if (outrosMasters === 0) {
      res.status(400).json({ error: 'Não é possível excluir o último usuário Master ativo.' });
      return;
    }
  }
  await prisma.$transaction([
    prisma.usuarioSistema.delete({ where: { id: alvo.id } }),
    prisma.auditLog.create({
      data: {
        entidade: 'UsuarioSistema',
        entidadeId: alvo.id,
        acao: 'DELETE',
        payload: JSON.stringify(alvo),
        autor: req.authUser?.usuario ?? 'SISTEMA',
      },
    }),
  ]);
  res.status(204).end();
}

export async function updateUser(req: Request, res: Response) {
  const input = userSchema.parse(req.body);
  validarTamanhoSenha(input.perfil, input.senha);
  const userId = z.string().parse(req.params.id);
  const data = {
    nome: input.nome,
    usuario: input.usuario.toLowerCase(),
    perfil: input.perfil,
    ativo: input.ativo,
    ...(input.senha ? { senhaHash: await bcrypt.hash(input.senha, 12) } : {}),
  };
  const user = await prisma.usuarioSistema.update({
    where: { id: userId },
    data,
    select: { id: true, nome: true, usuario: true, perfil: true, ativo: true },
  });
  res.json(user);
}