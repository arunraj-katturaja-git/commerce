import { Router } from 'express';

const router = Router();

router.post('/process', async (req, res) => {
  res.json({ message: 'Payment processed' });
});

router.get('/status/:transactionId', async (req, res) => {
  res.json({ message: `Get payment status for ${req.params.transactionId}` });
});

export default router;
