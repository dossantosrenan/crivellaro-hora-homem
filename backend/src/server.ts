import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { ZodError } from 'zod';
import routes from './routes/index.js';
import gestaoAvancadaRoutes from './routes/gestaoAvancadaRoutes.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'crivellaro-hora-homem-api' });
});

app.use('/api', routes);
app.use('/api/avancado', gestaoAvancadaRoutes);

// Tratamento global de erros
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Erro de validação',
      details: err.errors.map((e) => `${e.path.join('.')}: ${e.message}`),
    });
    return;
  }

  console.error('❌ Erro interno:', err);
  const message = err instanceof Error ? err.message : 'Erro interno do servidor';
  res.status(500).json({ error: message });
});

app.listen(PORT, () => {
  console.log(`🚀 Crivellaro Telemetry API rodando na porta ${PORT}`);
});
