import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma.js';

export const SESSION_COOKIE = 'crivellaro_session';
const SESSION_TTL_SECONDS = 60 * 60 * 8;

export interface AuthenticatedUser {
  id: string;
  nome: string;
  usuario: string;
  perfil: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET deve ter pelo menos 32 caracteres.');
  }
  return secret;
}

export function createSessionToken(userId: string): string {
  return jwt.sign({}, getSessionSecret(), {
    subject: userId,
    expiresIn: SESSION_TTL_SECONDS,
    issuer: 'crivellaro-hora-homem',
    audience: 'crivellaro-hora-homem-web',
  });
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/api',
  maxAge: SESSION_TTL_SECONDS * 1000,
};

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) {
    res.status(401).json({ error: 'Sessão encerrada. Entre novamente.' });
    return;
  }

  try {
    const claims = jwt.verify(token, getSessionSecret(), {
      issuer: 'crivellaro-hora-homem',
      audience: 'crivellaro-hora-homem-web',
    });
    if (typeof claims === 'string' || !claims.sub) {
      res.status(401).json({ error: 'Sessão inválida.' });
      return;
    }

    const user = await prisma.usuarioSistema.findUnique({
      where: { id: claims.sub },
      select: { id: true, nome: true, usuario: true, perfil: true, ativo: true },
    });
    if (!user?.ativo) {
      res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions, maxAge: undefined });
      res.status(401).json({ error: 'Usuário inativo ou inexistente.' });
      return;
    }

    req.authUser = {
      id: user.id,
      nome: user.nome,
      usuario: user.usuario,
      perfil: user.perfil,
    };
    next();
  } catch {
    res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions, maxAge: undefined });
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser || !roles.includes(req.authUser.perfil)) {
      res.status(403).json({ error: 'Você não tem permissão para esta ação.' });
      return;
    }
    next();
  };
}