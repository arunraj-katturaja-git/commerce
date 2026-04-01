import { Router, type Request } from 'express';
import {
  addCartItem,
  getCart,
  removeCartItem,
  updateCartItemQuantity,
} from '../services/cart.js';
import { normalizeLocale } from '../services/strapi.js';

const router = Router();

function getBearerToken(authorizationHeader?: string): string | undefined {
  if (!authorizationHeader) {
    return undefined;
  }

  const [scheme, token] = authorizationHeader.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token?.trim()) {
    return undefined;
  }

  return token.trim();
}

function getCartSession(req: Request) {
  return {
    locale: normalizeLocale(req.query.locale),
    sessionToken: getBearerToken(req.header('authorization')),
    guestToken: req.header('x-guest-token')?.trim() || undefined,
  };
}

router.get('/', async (req, res) => {
  try {
    const cart = await getCart(getCartSession(req));
    res.json({ success: true, data: cart });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch cart';
    res.status(500).json({ success: false, error: message });
  }
});

router.post('/items', async (req, res) => {
  const productId = String(req.body?.productId ?? '').trim();
  const variantId = String(req.body?.variantId ?? '').trim();
  const quantity = Number.parseInt(String(req.body?.quantity ?? '1'), 10);

  if (!productId || !variantId) {
    return res.status(400).json({ success: false, error: 'productId and variantId are required.' });
  }

  try {
    const cart = await addCartItem({
      ...getCartSession(req),
      productId,
      variantId,
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
    });
    res.status(201).json({ success: true, data: cart });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to add cart item';
    const statusCode =
      message.includes('session') ||
      message.includes('Product not found') ||
      message.includes('Variant not found') ||
      message.includes('out of stock')
        ? 400
        : 500;
    res.status(statusCode).json({ success: false, error: message });
  }
});

router.patch('/items/:itemId', async (req, res) => {
  const quantity = Number.parseInt(String(req.body?.quantity ?? ''), 10);

  if (!Number.isFinite(quantity) || quantity < 0) {
    return res.status(400).json({ success: false, error: 'quantity must be zero or a positive integer.' });
  }

  try {
    const cart = await updateCartItemQuantity({
      ...getCartSession(req),
      itemId: req.params.itemId,
      quantity,
    });
    res.json({ success: true, data: cart });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update cart item';
    const statusCode =
      message.includes('session') ||
      message.includes('Cart item not found') ||
      message.includes('Product not found') ||
      message.includes('Variant not found')
        ? 400
        : 500;
    res.status(statusCode).json({ success: false, error: message });
  }
});

router.delete('/items/:itemId', async (req, res) => {
  try {
    const cart = await removeCartItem({
      ...getCartSession(req),
      itemId: req.params.itemId,
    });
    res.json({ success: true, data: cart });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to remove cart item';
    const statusCode =
      message.includes('session') || message.includes('Cart item not found') ? 400 : 500;
    res.status(statusCode).json({ success: false, error: message });
  }
});

export default router;
