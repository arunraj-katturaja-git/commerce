import crypto from 'crypto';
import { pool } from '../config/database.js';
import {
  createOrderFromPrepared,
  prepareCheckout,
  type CommerceOrder,
  type OrderAddressInput,
} from './orders.js';
import type { AppLocale } from './strapi.js';

interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

interface CheckoutTokenPayload {
  address: OrderAddressInput;
  cartFingerprint: string;
  expiresAt: string;
  locale: AppLocale;
  saveAddress: boolean;
  totalAmount: number;
}

interface DbPaymentStatusRow {
  id: string;
  provider: string;
  provider_payment_id: string | null;
  status: string;
  amount: string;
  currency: string;
  order_id: string;
  order_number: string;
  order_status: string;
  payment_status: string;
}

export interface RazorpayCheckoutSession {
  provider: 'razorpay';
  keyId: string;
  amount: number;
  currency: string;
  razorpayOrderId: string;
  checkoutToken: string;
  merchantName: string;
  description: string;
  prefill: {
    name: string;
    contact: string;
  };
}

export interface PaymentStatus {
  paymentId: string;
  provider: string;
  providerPaymentId?: string;
  status: string;
  amount: number;
  currency: string;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
}

function asCurrency(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getRazorpayConfig(): { keyId: string; keySecret: string } {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    throw new Error('Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
  }

  return { keyId, keySecret };
}

function getCheckoutSessionSecret(): string {
  const explicitSecret = process.env.CHECKOUT_SESSION_SECRET?.trim();
  if (explicitSecret) {
    return explicitSecret;
  }

  if (process.env.RAZORPAY_KEY_SECRET?.trim()) {
    return process.env.RAZORPAY_KEY_SECRET.trim();
  }

  if (process.env.NODE_ENV !== 'production') {
    return 'mill-dev-checkout-secret';
  }

  throw new Error('Missing CHECKOUT_SESSION_SECRET for production payment verification.');
}

function createSignedCheckoutToken(payload: CheckoutTokenPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getCheckoutSessionSecret())
    .update(encodedPayload)
    .digest('hex');

  return `${encodedPayload}.${signature}`;
}

function verifySignedCheckoutToken(token: string): CheckoutTokenPayload {
  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) {
    throw new Error('Invalid checkout token.');
  }

  const expectedSignature = crypto
    .createHmac('sha256', getCheckoutSessionSecret())
    .update(encodedPayload)
    .digest('hex');

  const actualSignature = Buffer.from(signature, 'hex');
  const expectedSignatureBuffer = Buffer.from(expectedSignature, 'hex');

  if (
    actualSignature.length !== expectedSignatureBuffer.length ||
    !crypto.timingSafeEqual(actualSignature, expectedSignatureBuffer)
  ) {
    throw new Error('Invalid checkout token signature.');
  }

  const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as CheckoutTokenPayload;
  const expiresAt = Date.parse(payload.expiresAt);

  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    throw new Error('Checkout token expired. Please start payment again.');
  }

  return payload;
}

async function createRazorpayOrder(params: {
  amount: number;
  currency: string;
  receipt: string;
}): Promise<RazorpayOrderResponse> {
  const { keyId, keySecret } = getRazorpayConfig();
  const authHeader = Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64');

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: params.amount,
      currency: params.currency,
      receipt: params.receipt,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Unable to create Razorpay order: ${response.status} ${response.statusText}${errorText ? ` - ${errorText}` : ''}`,
    );
  }

  return (await response.json()) as RazorpayOrderResponse;
}

function verifyRazorpaySignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) {
  const { keySecret } = getRazorpayConfig();
  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');

  const actualSignature = Buffer.from(params.razorpaySignature, 'utf8');
  const expectedSignatureBuffer = Buffer.from(expectedSignature, 'utf8');

  if (
    actualSignature.length !== expectedSignatureBuffer.length ||
    !crypto.timingSafeEqual(actualSignature, expectedSignatureBuffer)
  ) {
    throw new Error('Payment signature verification failed.');
  }
}

export async function startRazorpayCheckout(params: {
  locale: AppLocale;
  sessionToken?: string;
  guestToken?: string;
  address: OrderAddressInput;
  saveAddress?: boolean;
}): Promise<RazorpayCheckoutSession> {
  const checkout = await prepareCheckout(params);
  const { keyId } = getRazorpayConfig();
  const amountInPaise = Math.round(checkout.totalAmount * 100);
  const receipt = `mill_${Date.now()}_${checkout.cartFingerprint.slice(0, 10)}`.slice(0, 40);
  const razorpayOrder = await createRazorpayOrder({
    amount: amountInPaise,
    currency: 'INR',
    receipt,
  });

  const checkoutToken = createSignedCheckoutToken({
    address: checkout.address,
    cartFingerprint: checkout.cartFingerprint,
    expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    locale: params.locale,
    saveAddress: params.saveAddress === true,
    totalAmount: checkout.totalAmount,
  });

  return {
    provider: 'razorpay',
    keyId,
    amount: razorpayOrder.amount,
    currency: razorpayOrder.currency,
    razorpayOrderId: razorpayOrder.id,
    checkoutToken,
    merchantName: process.env.STORE_NAME?.trim() || 'Sri Selliyamman Mill',
    description: `Secure payment for ${checkout.items.length} item${checkout.items.length === 1 ? '' : 's'}`,
    prefill: {
      name: checkout.address.fullName,
      contact: checkout.address.mobile,
    },
  };
}

export async function verifyRazorpayCheckout(params: {
  sessionToken?: string;
  guestToken?: string;
  checkoutToken: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<CommerceOrder> {
  const checkoutTokenPayload = verifySignedCheckoutToken(params.checkoutToken);
  verifyRazorpaySignature(params);

  const checkout = await prepareCheckout({
    locale: checkoutTokenPayload.locale,
    sessionToken: params.sessionToken,
    guestToken: params.guestToken,
    address: checkoutTokenPayload.address,
    saveAddress: checkoutTokenPayload.saveAddress,
  });

  if (
    checkout.cartFingerprint !== checkoutTokenPayload.cartFingerprint ||
    Math.round(checkout.totalAmount * 100) !== Math.round(checkoutTokenPayload.totalAmount * 100)
  ) {
    throw new Error('Cart changed during payment. Please start the payment again.');
  }

  return createOrderFromPrepared({
    checkout,
    paymentMethod: 'razorpay',
    paymentStatus: 'paid',
    providerPaymentId: params.razorpayPaymentId,
    paymentPayload: {
      checkoutTokenIssuedFor: checkoutTokenPayload.expiresAt,
      razorpayOrderId: params.razorpayOrderId,
      razorpayPaymentId: params.razorpayPaymentId,
      razorpaySignature: params.razorpaySignature,
      verifiedAt: new Date().toISOString(),
    },
  });
}

export async function getPaymentStatus(transactionId: string): Promise<PaymentStatus | null> {
  const normalizedTransactionId = transactionId.trim();
  if (!normalizedTransactionId) {
    throw new Error('Transaction id is required.');
  }

  const result = await pool.query<DbPaymentStatusRow>(
    `
      SELECT
        payments.id,
        payments.provider,
        payments.provider_payment_id,
        payments.status,
        payments.amount,
        payments.currency,
        orders.id AS order_id,
        orders.order_number,
        orders.status AS order_status,
        orders.payment_status
      FROM mill_commerce.payments
      INNER JOIN mill_commerce.orders ON orders.id = payments.order_id
      WHERE payments.provider_payment_id = $1
         OR payments.id::text = $1
      ORDER BY payments.created_at DESC
      LIMIT 1;
    `,
    [normalizedTransactionId],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    paymentId: row.id,
    provider: row.provider,
    providerPaymentId: row.provider_payment_id ?? undefined,
    status: row.status,
    amount: asCurrency(row.amount),
    currency: row.currency,
    orderId: row.order_id,
    orderNumber: row.order_number,
    orderStatus: row.order_status,
    paymentStatus: row.payment_status,
  };
}
