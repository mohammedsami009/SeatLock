import express from 'express';
import { register, login, health } from '../controllers/authController.js';

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.get('/health', health);

export default router;
