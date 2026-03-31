import { Router } from 'express';

const router = Router();

router.post('/register', async (req, res) => {
  res.status(201).json({ message: 'User registered' });
});

router.post('/login', async (req, res) => {
  res.json({ message: 'User logged in' });
});

router.get('/:userId', async (req, res) => {
  res.json({ message: `Get user ${req.params.userId}` });
});

export default router;
