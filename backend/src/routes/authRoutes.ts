import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  createUser,
  deleteUser,
  currentSession,
  listUsers,
  login,
  logout,
  updateUser,
} from '../controllers/authController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas de acesso. Aguarde 15 minutos.' },
});

router.post('/login', loginLimiter, login);
router.post('/logout', logout);
router.get('/session', requireAuth, currentSession);
router.get('/users', requireAuth, requireRole('Master'), listUsers);
router.post('/users', requireAuth, requireRole('Master'), createUser);
router.put('/users/:id', requireAuth, requireRole('Master'), updateUser);
router.delete('/users/:id', requireAuth, requireRole('Master'), deleteUser);

export default router;