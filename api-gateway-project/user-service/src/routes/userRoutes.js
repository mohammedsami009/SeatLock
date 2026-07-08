import express from 'express';
import { getAllUsers, getUserById, health } from '../controllers/userController.js';

const router = express.Router();

router.get('/users', getAllUsers);
router.get('/users/:id', getUserById);
// Primary health route used by internal service-to-service calls
router.get('/health', health);
// Alias — used when the gateway forwards /users/health (keeps full path)
router.get('/users/health', health);

export default router;
