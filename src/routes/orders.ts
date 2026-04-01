import { Router, type Request } from 'express';
import { createOrder, listOrders, type OrderAddressInput } from '../services/orders.js';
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

function getOrderSession(req: Request) {
  return {
    sessionToken: getBearerToken(req.header('authorization')),
    guestToken: req.header('x-guest-token')?.trim() || undefined,
  };
}

function readAddress(body: unknown): OrderAddressInput {
  const record = typeof body === 'object' && body ? (body as Record<string, unknown>) : {};

  return {
    fullName: String(record.fullName ?? ''),
    mobile: String(record.mobile ?? ''),
    line1: String(record.line1 ?? ''),
    line2: typeof record.line2 === 'string' ? record.line2 : undefined,
    city: String(record.city ?? ''),
    state: String(record.state ?? ''),
    postalCode: String(record.postalCode ?? ''),
    country: typeof record.country === 'string' ? record.country : undefined,
  };
}

router.get('/', async (req, res) => {
  try {
    const orders = await listOrders(getOrderSession(req));
    res.json({ success: true, data: orders });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch orders';
    res.status(500).json({ success: false, error: message });
  }
});

router.post('/', async (req, res) => {
  try {
    const order = await createOrder({
      ...getOrderSession(req),
      locale: normalizeLocale(req.query.locale),
      address: readAddress(req.body?.address),
      paymentMethod: 'mock',
      saveAddress: req.body?.saveAddress === true,
    });

    res.status(201).json({ success: true, data: order });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create order';
    const statusCode =
      message.includes('required') ||
      message.includes('Valid mobile') ||
      message.includes('Checkout session') ||
      message.includes('Cart is empty') ||
      message.includes('Product not found') ||
      message.includes('Variant not found')
        ? 400
        : 500;
    res.status(statusCode).json({ success: false, error: message });
  }
});

export default router;
