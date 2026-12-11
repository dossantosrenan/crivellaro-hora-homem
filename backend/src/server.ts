import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { ZodError } from 'zod';
import routes from './routes/index.js';
import gestaoAvancadaRoutes from './routes/gestaoAvancadaRoutes.js';
import authRoutes from './routes/authRoutes.js';
import dadosTesteRoutes from './routes/dadosTesteRoutes.js';
import processosAdminRoutes from './routes/processosAdminRoutes.js';
import masterDadosRoutes from './routes/masterDadosRoutes.js';
import finalizarProcessosRoutes from './routes/finalizarProcessosRoutes.js';
import lancamentoManualRoutes from './routes/lancamentoManualRoutes.js';
import monteUmidadeRoutes from './routes/monteUmidadeRoutes.js';
import solicitacoesRoutes from './routes/solicitacoesRoutes.js';
import cadastrosRapidosRoutes from './routes/cadastrosRapidosRoutes.js';
import ruasStartRoutes from './routes/ruasStartRoutes.js';
import midiasRoutes from './routes/midiasRoutes.js';
import colaboradoresGalpaoRoutes from './routes/colaboradoresGalpaoRoutes.js';
import { requireAuth } from './middleware/auth.js';
import { limitarPerfilCampo } from './middleware/perfilOperacional.js';
import { ensureInitialAdministrator } from './lib/bootstrap.js';
import { prisma } from './lib/prisma.js';
import { protegerRotasAsync, registrarErrosGlobais } from './lib/asyncErrors.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '6mb' }));
app.use(cookieParser());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'crivellaro-hora-homem-api' });
});

app.use('/api/auth', authRoutes);
app.use('/api/dados-teste', requireAuth, limitarPerfilCampo, dadosTesteRoutes);
app.use('/api/processos-admin', requireAuth, limitarPerfilCampo, processosAdminRoutes);
app.use('/api/master-dados', requireAuth, limitarPerfilCampo, masterDadosRoutes);
app.use('/api/finalizar-processos', requireAuth, limitarPerfilCampo, finalizarProcessosRoutes);
// Antes de '/api': o apontador (perfil de campo) usa o lançamento manual.
app.use('/api/operations/lancamento-manual', requireAuth, limitarPerfilCampo, lancamentoManualRoutes);
app.use('/api/operations/monte-umidade', requireAuth, limitarPerfilCampo, monteUmidadeRoutes);
app.use('/api/operations/cadastros-rapidos', requireAuth, limitarPerfilCampo, cadastrosRapidosRoutes);
app.use('/api/operations/solicitacoes', requireAuth, limitarPerfilCampo, solicitacoesRoutes);
app.use('/api/operations/ruas-start', requireAuth, limitarPerfilCampo, ruasStartRoutes);
// Aba Fotos e Vídeos: arquivo central das mídias de todos os processos (todos os perfis).
app.use('/api/operations/midias', requireAuth, limitarPerfilCampo, midiasRoutes);
// Aba Colaboradores: pessoas por galpão hoje e transferência entre galpões (todos os perfis).
app.use('/api/operations/colaboradores-galpao', requireAuth, limitarPerfilCampo, colaboradoresGalpaoRoutes);
app.use('/api', requireAuth, limitarPerfilCampo, routes);
app.use('/api/avancado', requireAuth, limitarPerfilCampo, gestaoAvancadaRoutes);

// Servir frontend estático em produção (SPA)
const frontendDistCandidates = [
  path.resolve(__dirname, '../../frontend/dist'),
  path.resolve(process.cwd(), '../frontend/dist'),
  path.resolve(process.cwd(), 'frontend/dist'),
];
const frontendDistPath = frontendDistCandidates.find((p) => fs.existsSync(p));
if (frontendDistPath) {
  app.use(express.static(frontendDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

// Tratamento global de erros
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: `Dados inválidos: ${err.errors.map((e) => `${e.path.join('.')} (${e.message})`).join('; ')}`,
      details: err.errors.map((e) => `${e.path.join('.')}: ${e.message}`),
    });
    return;
  }

  if (typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002') {
    res.status(409).json({ error: 'Já existe um cadastro com esse valor (ex.: usuário/login já em uso).' });
    return;
  }

  console.error('❌ Erro interno:', err);
  const message = err instanceof Error ? err.message : 'Erro interno do servidor';
  res.status(500).json({ error: message });
});

function comTimeout<T>(promessa: Promise<T>, ms: number, etapa: string): Promise<T> {
  return Promise.race([
    promessa,
    new Promise<T>((_, rejeitar) =>
      setTimeout(() => rejeitar(new Error(`Tempo esgotado (${ms / 1000}s) na etapa: ${etapa}`)), ms)
    ),
  ]);
}

registrarErrosGlobais();
protegerRotasAsync(app);

async function startServer() {
  console.log('[inicio] 1/3 Conectando ao banco de dados...');
  if (!process.env.DATABASE_URL) {
    throw new Error('Variável DATABASE_URL não definida no ambiente (Render > Environment).');
  }
  await comTimeout(prisma.$connect(), 20000, 'conectar ao banco (confira DATABASE_URL)');
  console.log('[inicio] 2/3 Banco conectado. Verificando usuário Master inicial...');
  await comTimeout(ensureInitialAdministrator(), 20000, 'criar usuário Master inicial');
  console.log('[inicio] 3/3 Iniciando servidor HTTP...');
  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Crivellaro Telemetry API rodando na porta ${PORT}`);
  });
}

startServer().catch(error => {
  console.error('Falha ao iniciar a API:', error);
  process.exit(1);
});
