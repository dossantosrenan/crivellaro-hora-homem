import { Router } from 'express';
import {
  getOperationalReport,
  getOperationalSnapshot,
  deleteOperationalEvidence,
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

export default router;
