import express, { Router } from 'express';
import {
  getOperationalReport,
  getOperationalSnapshot,
  deleteOperationalEvidence,
  getOperationalEvidenceFile,
  LIMITE_VIDEO_BYTES,
  saveOperationalVideo,
  listOperationalEvidence,
  saveOperationalEvidence,
  saveOperationalSnapshot,
} from '../controllers/operationalController.js';
import { mensagemDuplicado, processoComMesmoNumero } from '../lib/numeroProcesso.js';

const router = Router();

router.get('/', getOperationalSnapshot);
router.put('/snapshot', saveOperationalSnapshot);
router.get('/report', getOperationalReport);
router.get('/evidence', listOperationalEvidence);
router.post('/evidence', saveOperationalEvidence);
router.delete('/evidence/:id', deleteOperationalEvidence);
// Vídeo de evidência: corpo binário (não passa pelo JSON de 6 MB).
router.post('/evidence/video', express.raw({ type: 'video/*', limit: LIMITE_VIDEO_BYTES }), saveOperationalVideo);
router.get('/evidence/:id/arquivo', getOperationalEvidenceFile);
/** Confere se o nº do processo já existe (antes de abrir ou corrigir). ?numero=&ignorar=<id> */
router.get('/numero-processo', (req, res, next) => {
  const numero = String(req.query.numero ?? '').slice(0, 100);
  const ignorar = req.query.ignorar ? String(req.query.ignorar).slice(0, 100) : undefined;
  processoComMesmoNumero(numero, ignorar)
    .then(p => res.json(p ? { existe: true, rua: p.rua, status: p.status, numero: p.numeroProcesso, mensagem: mensagemDuplicado(p) } : { existe: false }))
    .catch(next);
});

export default router;
