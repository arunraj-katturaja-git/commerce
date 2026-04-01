import crypto from 'crypto';
import type { QueryResult, QueryResultRow } from 'pg';
import { pool } from '../config/database.js';
import { normalizeMobile } from './auth.js';
import type { AppLocale, CommerceProduct } from './strapi.js';
import { getProductByIdentifier } from './strapi.js';

interface Queryable {
  query: <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ) => Promise<QueryResult<T>>;
}

interface OrderOwner {
  kind: 'user' | 'guest';
  userId?: string;
  guestSessionId?: string;
}

interface DbCartItemRow {
  id: string;
  product_id: string;
  variant_id: string;
  quantity: number;
  unit_price: string;
}

interface DbOrderRow {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  subtotal: string;
  shipping_amount: string;
  discount_amount: string;
  total_amount: string;
  address_snapshot: Record<string, unknown>;
  created_at: Date;
  placed_at: Date | null;
}

interface DbOrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  variant_id: string;
  product_name: string;
  variant_label: string;
  quantity: number;
  unit_price: string;
  line_total: string;
}

export interface OrderAddressInput {
  fullName: string;
  mobile: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country?: string;
}

export interface CommerceOrderItem {
  id: string;
  productId: string;
  variantId: string;
  productName: string;
  variantLabel: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface CommerceOrder {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  subtotal: number;
  shippingAmount: number;
  discountAmount: number;
  totalAmount: number;
  placedAt?: string;
  address: OrderAddressInput;
  items: CommerceOrderItem[];
}

export interface PreparedCheckout {
  owner: OrderOwner;
  address: OrderAddressInput;
  saveAddress: boolean;
  items: CommerceOrderItem[];
  subtotal: number;
  shippingAmount: number;
  discountAmount: number;
  totalAmount: number;
  cartFingerprint: string;
}

export type PaymentMethod = 'cod' | 'mock' | 'razorpay';

function hashValue(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function asCurrency(value: string | number): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function readAddressSnapshot(snapshot: Record<string, unknown>): OrderAddressInput {
  return {
    fullName: typeof snapshot.fullName === 'string' ? snapshot.fullName : '',
    mobile: typeof snapshot.mobile === 'string' ? snapshot.mobile : '',
    line1: typeof snapshot.line1 === 'string' ? snapshot.line1 : '',
    line2: typeof snapshot.line2 === 'string' ? snapshot.line2 : undefined,
    city: typeof snapshot.city === 'string' ? snapshot.city : '',
    state: typeof snapshot.state === 'string' ? snapshot.state : '',
    postalCode: typeof snapshot.postalCode === 'string' ? snapshot.postalCode : '',
    country: typeof snapshot.country === 'string' ? snapshot.country : undefined,
  };
}

function buildOrderNumber(): string {
  const stamp = Date.now().toString().slice(-8);
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ORD-${stamp}-${suffix}`;
}

function normalizeAddress(address: OrderAddressInput): OrderAddressInput {
  const normalizedMobile = normalizeMobile(address.mobile);

  if (!address.fullName.trim()) {
    throw new Error('Full name is required.');
  }

  if (!normalizedMobile) {
    throw new Error('Valid mobile number is required.');
  }

  if (!address.line1.trim() || !address.city.trim() || !address.state.trim() || !address.postalCode.trim()) {
    throw new Error('Address line 1, city, state, and postal code are required.');
  }

  return {
    fullName: address.fullName.trim(),
    mobile: normalizedMobile,
    line1: address.line1.trim(),
    line2: address.line2?.trim() || undefined,
    city: address.city.trim(),
    state: address.state.trim(),
    postalCode: address.postalCode.trim(),
    country: address.country?.trim() || 'India',
  };
}

async function resolveOrderOwner(params: {
  sessionToken?: string;
  guestToken?: string;
}): Promise<OrderOwner | null> {
  const sessionToken = params.sessionToken?.trim();
  if (sessionToken) {
    const sessionResult = await pool.query<{ user_id: string }>(
      `
        SELECT user_id
        FROM mill_commerce.sessions
        WHERE session_token_hash = $1
          AND expires_at > NOW()
        LIMIT 1;
      `,
      [hashValue(sessionToken)],
    );

    const session = sessionResult.rows[0];
    if (!session) {
      return null;
    }

    return {
      kind: 'user',
      userId: session.user_id,
    };
  }

  const guestToken = params.guestToken?.trim();
  if (guestToken) {
    const guestResult = await pool.query<{ id: string }>(
      `
        SELECT id
        FROM mill_commerce.guest_sessions
        WHERE guest_token_hash = $1
          AND expires_at > NOW()
        LIMIT 1;
      `,
      [hashValue(guestToken)],
    );

    const guest = guestResult.rows[0];
    if (!guest) {
      return null;
    }

    return {
      kind: 'guest',
      guestSessionId: guest.id,
    };
  }

  return null;
}

async function listOwnedCartRows(db: Queryable, owner: OrderOwner): Promise<DbCartItemRow[]> {
  if (owner.kind === 'user') {
    const result = await db.query<DbCartItemRow>(
      `
        SELECT id, product_id, variant_id, quantity, unit_price
        FROM mill_commerce.cart_items
        WHERE user_id = $1
        ORDER BY created_at ASC;
      `,
      [owner.userId],
    );

    return result.rows;
  }

  const result = await db.query<DbCartItemRow>(
    `
      SELECT id, product_id, variant_id, quantity, unit_price
      FROM mill_commerce.cart_items
      WHERE guest_session_id = $1
      ORDER BY created_at ASC;
    `,
    [owner.guestSessionId],
  );

  return result.rows;
}

async function resolveCartLine(
  locale: AppLocale,
  row: DbCartItemRow,
): Promise<{
  product: CommerceProduct;
  variant: CommerceProduct['variants'][number];
}> {
  const product = await getProductByIdentifier(locale, row.product_id);

  if (!product) {
    throw new Error('Product not found while creating order.');
  }

  const variant = product.variants.find((entry) => entry.id === row.variant_id);
  if (!variant) {
    throw new Error('Variant not found while creating order.');
  }

  return { product, variant };
}

function buildCartFingerprint(items: CommerceOrderItem[], totalAmount: number): string {
  return hashValue(
    JSON.stringify({
      items: items.map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
      totalAmount,
    }),
  );
}

async function mapOrdersWithItems(rows: DbOrderRow[]): Promise<CommerceOrder[]> {
  if (rows.length === 0) {
    return [];
  }

  const orderIds = rows.map((row) => row.id);
  const itemsResult = await pool.query<DbOrderItemRow>(
    `
      SELECT id, order_id, product_id, variant_id, product_name, variant_label, quantity, unit_price, line_total
      FROM mill_commerce.order_items
      WHERE order_id = ANY($1::uuid[])
      ORDER BY created_at ASC;
    `,
    [orderIds],
  );

  return rows.map((row) => {
    const items = itemsResult.rows
      .filter((item) => item.order_id === row.id)
      .map((item) => ({
        id: item.id,
        productId: item.product_id,
        variantId: item.variant_id,
        productName: item.product_name,
        variantLabel: item.variant_label,
        quantity: item.quantity,
        unitPrice: asCurrency(item.unit_price),
        lineTotal: asCurrency(item.line_total),
      }));

    return {
      id: row.id,
      orderNumber: row.order_number,
      status: row.status,
      paymentStatus: row.payment_status,
      subtotal: asCurrency(row.subtotal),
      shippingAmount: asCurrency(row.shipping_amount),
      discountAmount: asCurrency(row.discount_amount),
      totalAmount: asCurrency(row.total_amount),
      placedAt: row.placed_at?.toISOString() ?? row.created_at.toISOString(),
      address: readAddressSnapshot(row.address_snapshot),
      items,
    };
  });
}

export async function prepareCheckout(params: {
  locale: AppLocale;
  sessionToken?: string;
  guestToken?: string;
  address: OrderAddressInput;
  saveAddress?: boolean;
}): Promise<PreparedCheckout> {
  const owner = await resolveOrderOwner(params);
  if (!owner) {
    throw new Error('Checkout session not found.');
  }

  const address = normalizeAddress(params.address);
  const cartRows = await listOwnedCartRows(pool, owner);

  if (cartRows.length === 0) {
    throw new Error('Cart is empty.');
  }

  const items = await Promise.all(
    cartRows.map(async (row) => {
      const { product, variant } = await resolveCartLine(params.locale, row);
      const quantity = row.quantity;
      const unitPrice = asCurrency(row.unit_price) || variant.price;
      const lineTotal = unitPrice * quantity;

      return {
        id: row.id,
        productId: product.id,
        variantId: variant.id,
        productName: product.name,
        variantLabel: variant.label,
        quantity,
        unitPrice,
        lineTotal,
      } satisfies CommerceOrderItem;
    }),
  );

  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const shippingAmount = 0;
  const discountAmount = 0;
  const totalAmount = subtotal + shippingAmount - discountAmount;

  return {
    owner,
    address,
    saveAddress: params.saveAddress === true,
    items,
    subtotal,
    shippingAmount,
    discountAmount,
    totalAmount,
    cartFingerprint: buildCartFingerprint(items, totalAmount),
  };
}

export async function createOrderFromPrepared(params: {
  checkout: PreparedCheckout;
  paymentMethod: PaymentMethod;
  paymentStatus: string;
  providerPaymentId?: string | null;
  paymentPayload?: Record<string, unknown>;
  orderStatus?: string;
  clearCart?: boolean;
}): Promise<CommerceOrder> {
  const { checkout } = params;
  const orderStatus = params.orderStatus ?? 'placed';
  const paymentMethod = params.paymentMethod;
  const orderNumber = buildOrderNumber();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (checkout.owner.kind === 'user' && checkout.saveAddress) {
      await client.query(
        `
          INSERT INTO mill_commerce.addresses (
            user_id,
            full_name,
            mobile,
            line1,
            line2,
            city,
            state,
            postal_code,
            country
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);
        `,
        [
          checkout.owner.userId,
          checkout.address.fullName,
          checkout.address.mobile,
          checkout.address.line1,
          checkout.address.line2 ?? null,
          checkout.address.city,
          checkout.address.state,
          checkout.address.postalCode,
          checkout.address.country,
        ],
      );
    }

    const orderResult = await client.query<DbOrderRow>(
      `
        INSERT INTO mill_commerce.orders (
          order_number,
          user_id,
          guest_session_id,
          status,
          payment_status,
          subtotal,
          shipping_amount,
          discount_amount,
          total_amount,
          address_snapshot,
          placed_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, NOW())
        RETURNING
          id,
          order_number,
          status,
          payment_status,
          subtotal,
          shipping_amount,
          discount_amount,
          total_amount,
          address_snapshot,
          created_at,
          placed_at;
      `,
      [
        orderNumber,
        checkout.owner.userId ?? null,
        checkout.owner.guestSessionId ?? null,
        orderStatus,
        params.paymentStatus,
        checkout.subtotal,
        checkout.shippingAmount,
        checkout.discountAmount,
        checkout.totalAmount,
        JSON.stringify(checkout.address),
      ],
    );

    const order = orderResult.rows[0];

    for (const item of checkout.items) {
      await client.query(
        `
          INSERT INTO mill_commerce.order_items (
            order_id,
            product_id,
            variant_id,
            product_name,
            variant_label,
            quantity,
            unit_price,
            line_total
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8);
        `,
        [
          order.id,
          item.productId,
          item.variantId,
          item.productName,
          item.variantLabel,
          item.quantity,
          item.unitPrice,
          item.lineTotal,
        ],
      );
    }

    await client.query(
      `
        INSERT INTO mill_commerce.payments (
          order_id,
          provider,
          provider_payment_id,
          status,
          amount,
          currency,
          payload
        )
        VALUES ($1, $2, $3, $4, $5, 'INR', $6::jsonb);
      `,
      [
        order.id,
        paymentMethod,
        params.providerPaymentId ?? null,
        params.paymentStatus,
        checkout.totalAmount,
        JSON.stringify(params.paymentPayload ?? { paymentMethod }),
      ],
    );

    if (params.clearCart !== false) {
      if (checkout.owner.kind === 'user') {
        await client.query(`DELETE FROM mill_commerce.cart_items WHERE user_id = $1;`, [checkout.owner.userId]);
      } else {
        await client.query(`DELETE FROM mill_commerce.cart_items WHERE guest_session_id = $1;`, [
          checkout.owner.guestSessionId,
        ]);
      }
    }

    await client.query('COMMIT');

    const [mappedOrder] = await mapOrdersWithItems([order]);
    return mappedOrder;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function createOrder(params: {
  locale: AppLocale;
  sessionToken?: string;
  guestToken?: string;
  address: OrderAddressInput;
  paymentMethod?: 'cod' | 'mock';
  saveAddress?: boolean;
}): Promise<CommerceOrder> {
  const checkout = await prepareCheckout(params);
  const paymentMethod = params.paymentMethod ?? 'cod';

  return createOrderFromPrepared({
    checkout,
    paymentMethod,
    paymentStatus: paymentMethod === 'mock' ? 'paid' : 'pending',
    providerPaymentId:
      paymentMethod === 'mock' ? `mock_${crypto.randomBytes(4).toString('hex')}` : null,
    paymentPayload: { paymentMethod },
  });
}

export async function listOrders(params: {
  sessionToken?: string;
  guestToken?: string;
}): Promise<CommerceOrder[]> {
  const owner = await resolveOrderOwner(params);
  if (!owner) {
    return [];
  }

  const rowsResult = await pool.query<DbOrderRow>(
    owner.kind === 'user'
      ? `
          SELECT
            id,
            order_number,
            status,
            payment_status,
            subtotal,
            shipping_amount,
            discount_amount,
            total_amount,
            address_snapshot,
            created_at,
            placed_at
          FROM mill_commerce.orders
          WHERE user_id = $1
          ORDER BY created_at DESC;
        `
      : `
          SELECT
            id,
            order_number,
            status,
            payment_status,
            subtotal,
            shipping_amount,
            discount_amount,
            total_amount,
            address_snapshot,
            created_at,
            placed_at
          FROM mill_commerce.orders
          WHERE guest_session_id = $1
          ORDER BY created_at DESC;
        `,
    [owner.kind === 'user' ? owner.userId : owner.guestSessionId],
  );

  return mapOrdersWithItems(rowsResult.rows);
}
