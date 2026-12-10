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

export default router;
