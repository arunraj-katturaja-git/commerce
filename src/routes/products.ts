import { Router } from 'express';
import {
  getProductByIdentifier,
  getProducts,
  normalizeLocale,
} from '../services/strapi.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const locale = normalizeLocale(req.query.locale);
    const limit = Number.parseInt(String(req.query.limit ?? '24'), 10);
    const featured = req.query.featured === 'true';

    const products = await getProducts(locale, {
      limit: Number.isFinite(limit) && limit > 0 ? limit : 24,
      featured,
    });

    res.json({
      success: true,
      data: products,
      meta: {
        locale,
        count: products.length,
        featured,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch products';
    res.status(500).json({ success: false, error: message });
  }
});

router.get('/:identifier', async (req, res) => {
  try {
    const locale = normalizeLocale(req.query.locale);
    const product = await getProductByIdentifier(locale, req.params.identifier);

    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    res.json({ success: true, data: product });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch product';
    res.status(500).json({ success: false, error: message });
  }
});

router.post('/', async (_req, res) => {
  res.status(501).json({
    success: false,
    error: 'Product creation is managed in Strapi, not the commerce API.',
  });
});

export default router;
