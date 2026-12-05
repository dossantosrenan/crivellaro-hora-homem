import { Router } from 'express';
import {
  listarRuas,
  criarRua,
  atualizarRua,
  excluirRua,
  listarMaquinas,
  criarMaquina,
  atualizarMaquina,
  excluirMaquina,
  listarColaboradores,
  criarColaborador,
  atualizarColaborador,
  excluirColaborador,
  listarAtividades,
  criarAtividade,
  atualizarAtividade,
  excluirAtividade,
} from '../controllers/cadastrosController.js';
import {
  listarApontamentos,
  iniciarApontamento,
  encerrarApontamento,
  adicionarPausa,
  trocarRuaEmTempoReal,
} from '../controllers/apontamentosController.js';
import { getAnalyticsDashboard } from '../controllers/analyticsController.js';
import importacaoRoutes from './importacaoRoutes.js';
import operationalRoutes from './operationalRoutes.js';

const router = Router();

// Ruas
router.get('/ruas', listarRuas);
router.post('/ruas', criarRua);
router.put('/ruas/:id', atualizarRua);
router.delete('/ruas/:id', excluirRua);

// Máquinas
router.get('/maquinas', listarMaquinas);
router.post('/maquinas', criarMaquina);
router.put('/maquinas/:id', atualizarMaquina);
router.delete('/maquinas/:id', excluirMaquina);

// Colaboradores
router.get('/colaboradores', listarColaboradores);
router.post('/colaboradores', criarColaborador);
router.put('/colaboradores/:id', atualizarColaborador);
router.delete('/colaboradores/:id', excluirColaborador);

// Atividades
router.get('/atividades', listarAtividades);
router.post('/atividades', criarAtividade);
router.put('/atividades/:id', atualizarAtividade);
router.delete('/atividades/:id', excluirAtividade);

// Apontamentos
router.get('/apontamentos', listarApontamentos);
router.post('/apontamentos/iniciar', iniciarApontamento);
router.post('/apontamentos/:id/encerrar', encerrarApontamento);
router.post('/apontamentos/:id/pausas', adicionarPausa);
router.post('/apontamentos/:id/trocar-rua', trocarRuaEmTempoReal);

// Analytics
router.get('/analytics/dashboard', getAnalyticsDashboard);

// Importação em lote (Excel)
router.use('/importacao', importacaoRoutes);
router.use('/operations', operationalRoutes);

export default router;
