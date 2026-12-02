import { Router } from 'express';
import {
  getMetadataEstendida,
  setVinculoColaborador,
  setCapacidadeRua,
  desligarColaborador,
  getColaboradorDrilldown,
} from '../controllers/gestaoAvancadaController.js';

const router = Router();

router.get('/metadata', getMetadataEstendida);
router.put('/colaboradores/:id/vinculo', setVinculoColaborador);
router.post('/colaboradores/:id/desligar', desligarColaborador);
router.get('/colaboradores/:id/drilldown', getColaboradorDrilldown);
router.put('/ruas/:id/capacidade', setCapacidadeRua);

export default router;
