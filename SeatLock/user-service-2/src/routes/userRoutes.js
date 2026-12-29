import express from 'express';
import { getAllUsers, getUserById, health } from '../controllers/userController.js';

const router = express.Router();

router.get('/users', getAllUsers);
// Primary health route used by internal service-to-service calls
router.get('/health', health);
// Alias — used when the gateway forwards /users/health (keeps full path)
router.get('/users/health', health);
// Must be after /users/health to avoid routing conflicts
router.get('/users/:id', getUserById);

export default router;
