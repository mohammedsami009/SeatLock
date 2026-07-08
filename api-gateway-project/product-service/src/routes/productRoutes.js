import express from 'express';
import { getAllProducts, getProductById, health } from '../controllers/productController.js';

const router = express.Router();

router.get('/products', getAllProducts);
router.get('/products/:id', getProductById);
router.get('/health', health);

export default router;
