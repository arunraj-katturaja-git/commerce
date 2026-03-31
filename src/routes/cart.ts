import { Router } from 'express';

const router = Router();

router.get('/:userId', async (req, res) => {
  res.json({ message: `Get cart for user ${req.params.userId}` });
});

router.post('/:userId/add', async (req, res) => {
  res.json({ message: 'Item added to cart' });
});

router.delete('/:userId/remove/:itemId', async (req, res) => {
  res.json({ message: 'Item removed from cart' });
});

export default router;
