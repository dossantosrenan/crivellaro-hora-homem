import bcrypt from 'bcryptjs';
import { prisma } from './prisma.js';

export async function ensureInitialAdministrator(): Promise<void> {
  const accountCount = await prisma.usuarioSistema.count();
  if (accountCount > 0) return;

  const password = process.env.INITIAL_ADMIN_PASSWORD;
  if (!password || password.length < 12) {
    throw new Error('Defina INITIAL_ADMIN_PASSWORD (mínimo 12 caracteres) para criar o primeiro usuário Master.');
  }

  await prisma.usuarioSistema.create({
    data: {
      nome: 'Administrador Master',
      usuario: 'master',
      senhaHash: await bcrypt.hash(password, 12),
      perfil: 'Master',
    },
  });
  console.info('Usuário Master inicial criado a partir de INITIAL_ADMIN_PASSWORD.');
}