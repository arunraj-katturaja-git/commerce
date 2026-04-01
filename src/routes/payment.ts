import { Router, type Request } from 'express';
import type { AppLocale } from '../services/strapi.js';
import {
  getPaymentStatus,
  startRazorpayCheckout,
  verifyRazorpayCheckout,
} from '../services/payments.js';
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

function getPaymentSession(req: Request) {
  return {
    sessionToken: getBearerToken(req.header('authorization')),
    guestToken: req.header('x-guest-token')?.trim() || undefined,
  };
}

function readLocale(req: Request): AppLocale {
  return normalizeLocale(req.query.locale ?? req.body?.locale);
}

function readAddress(body: unknown) {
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

router.post('/process', async (req, res) => {
  try {
    const session = await startRazorpayCheckout({
      ...getPaymentSession(req),
      locale: readLocale(req),
      address: readAddress(req.body?.address),
      saveAddress: req.body?.saveAddress === true,
    });

    res.json({ success: true, data: session });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to start payment';
    const statusCode =
      message.includes('required') ||
      message.includes('Valid mobile') ||
      message.includes('Checkout session') ||
      message.includes('Cart is empty') ||
      message.includes('Product not found') ||
      message.includes('Variant not found') ||
      message.includes('Razorpay is not configured')
        ? 400
        : 500;
    res.status(statusCode).json({ success: false, error: message });
  }
});

router.post('/verify', async (req, res) => {
  try {
    const order = await verifyRazorpayCheckout({
      ...getPaymentSession(req),
      checkoutToken: String(req.body?.checkoutToken ?? ''),
      razorpayOrderId: String(req.body?.razorpayOrderId ?? ''),
      razorpayPaymentId: String(req.body?.razorpayPaymentId ?? ''),
      razorpaySignature: String(req.body?.razorpaySignature ?? ''),
    });

    res.json({ success: true, data: order });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to verify payment';
    const statusCode =
      message.includes('Invalid checkout token') ||
      message.includes('Checkout token expired') ||
      message.includes('Payment signature verification failed') ||
      message.includes('Cart changed during payment') ||
      message.includes('Checkout session') ||
      message.includes('Cart is empty')
        ? 400
        : 500;
    res.status(statusCode).json({ success: false, error: message });
  }
});

router.get('/status/:transactionId', async (req, res) => {
  try {
    const status = await getPaymentStatus(req.params.transactionId);

    if (!status) {
      return res.status(404).json({ success: false, error: 'Payment not found.' });
    }

    res.json({ success: true, data: status });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch payment status';
    const statusCode = message.includes('Transaction id is required') ? 400 : 500;
    res.status(statusCode).json({ success: false, error: message });
  }
});

export default router;
