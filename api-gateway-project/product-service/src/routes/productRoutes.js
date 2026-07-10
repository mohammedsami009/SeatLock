import express from 'express';
import { getAllProducts, getProductById, health } from '../controllers/productController.js';

const router = express.Router();

router.get('/products', getAllProducts);
// Alias — used when the gateway forwards /products/health (keeps full path)
router.get('/products/health', health);
router.get('/products/:id', getProductById);
// Primary health route used by internal service-to-service calls
router.get('/health', health);

export default router;
