import { Router } from 'express';

const router = Router();

router.get('/:userId', async (req, res) => {
  res.json({ message: `Get orders for user ${req.params.userId}` });
});

router.post('/', async (req, res) => {
  res.status(201).json({ message: 'Order created' });
});

router.get('/:orderId/status', async (req, res) => {
  res.json({ message: `Get order status for ${req.params.orderId}` });
});

export default router;
