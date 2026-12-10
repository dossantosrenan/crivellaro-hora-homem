/**
 * Perfis de campo (Operador e Supervisor/Líder) só usam a tela "Iniciar Processo".
 * Bloqueia no servidor tudo o que essa tela não precisa — esconder o menu não basta.
 *
 * Liberado para eles: /api/operations/* (processos, sessões, fotos e vídeos), correção do
 * processo em /api/processos-admin (exceto o que é só do Master) e leitura de
 * colaboradores/ruas (sugestões de nomes). /api/auth fica fora deste filtro.
 */
import { NextFunction, Request, Response } from 'express';

export const PERFIS_CAMPO = ['Operador', 'Supervisor'];

export function limitarPerfilCampo(req: Request, res: Response, next: NextFunction) {
  if (!req.authUser || !PERFIS_CAMPO.includes(req.authUser.perfil)) return next();
  const caminho = req.originalUrl.split('?')[0];
  const liberado =
    caminho.startsWith('/api/operations') ||
    // Correção do processo (nº, caçamba, equipe…): a própria rota decide o que é só do Master.
    caminho.startsWith('/api/processos-admin') ||
    (req.method === 'GET' && (caminho === '/api/colaboradores' || caminho === '/api/ruas'));
  if (liberado) return next();
  res.status(403).json({ error: 'Seu acesso é só para lançar e acompanhar os processos.' });
}
