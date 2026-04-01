import crypto from 'crypto';
import type { QueryResult, QueryResultRow } from 'pg';
import { pool } from '../config/database.js';
import type { AppLocale, CommerceProduct } from './strapi.js';
import { getProductByIdentifier } from './strapi.js';

interface Queryable {
  query: <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ) => Promise<QueryResult<T>>;
}

interface CartOwner {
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

export interface CommerceCartItem {
  id: string;
  productId: string;
  productSlug: string;
  productName: string;
  imageUrl?: string;
  variantId: string;
  variantLabel: string;
  unitPrice: number;
  compareAtPrice?: number;
  quantity: number;
  lineTotal: number;
  inStock: boolean;
  stockQuantity: number;
}

export interface CommerceCart {
  items: CommerceCartItem[];
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  currency: string;
}

function hashValue(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function emptyCart(): CommerceCart {
  return {
    items: [],
    itemCount: 0,
    totalQuantity: 0,
    subtotal: 0,
    currency: 'INR',
  };
}

async function resolveCartOwner(params: {
  sessionToken?: string;
  guestToken?: string;
}): Promise<CartOwner | null> {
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

async function listCartRows(db: Queryable, owner: CartOwner): Promise<DbCartItemRow[]> {
  if (owner.kind === 'user') {
    const result = await db.query<DbCartItemRow>(
      `
        SELECT id, product_id, variant_id, quantity, unit_price
        FROM mill_commerce.cart_items
        WHERE user_id = $1
        ORDER BY created_at DESC;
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
      ORDER BY created_at DESC;
    `,
    [owner.guestSessionId],
  );

  return result.rows;
}

async function ensureProductVariant(
  locale: AppLocale,
  productIdentifier: string,
  variantId: string,
): Promise<{ product: CommerceProduct; variant: CommerceProduct['variants'][number] }> {
  const product = await getProductByIdentifier(locale, productIdentifier);

  if (!product) {
    throw new Error('Product not found.');
  }

  const variant = product.variants.find((entry) => entry.id === variantId);
  if (!variant) {
    throw new Error('Variant not found for product.');
  }

  return { product, variant };
}

function buildCart(items: CommerceCartItem[]): CommerceCart {
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);

  return {
    items,
    itemCount: items.length,
    totalQuantity,
    subtotal,
    currency: 'INR',
  };
}

async function mapCartRow(locale: AppLocale, row: DbCartItemRow): Promise<CommerceCartItem | null> {
  const product = await getProductByIdentifier(locale, row.product_id);
  if (!product) {
    return null;
  }

  const variant = product.variants.find((entry) => entry.id === row.variant_id);
  if (!variant) {
    return null;
  }

  const unitPrice = Number.parseFloat(row.unit_price);

  return {
    id: row.id,
    productId: product.id,
    productSlug: product.slug,
    productName: product.name,
    imageUrl: product.imageUrl,
    variantId: variant.id,
    variantLabel: variant.label,
    unitPrice,
    compareAtPrice: variant.compareAtPrice,
    quantity: row.quantity,
    lineTotal: unitPrice * row.quantity,
    inStock: variant.stockQuantity > 0,
    stockQuantity: variant.stockQuantity,
  };
}

export async function getCart(params: {
  locale: AppLocale;
  sessionToken?: string;
  guestToken?: string;
}): Promise<CommerceCart> {
  const owner = await resolveCartOwner(params);
  if (!owner) {
    return emptyCart();
  }

  const rows = await listCartRows(pool, owner);
  if (rows.length === 0) {
    return emptyCart();
  }

  const mapped = await Promise.all(rows.map((row) => mapCartRow(params.locale, row)));
  return buildCart(mapped.filter((item): item is CommerceCartItem => Boolean(item)));
}

export async function addCartItem(params: {
  locale: AppLocale;
  sessionToken?: string;
  guestToken?: string;
  productId: string;
  variantId: string;
  quantity: number;
}): Promise<CommerceCart> {
  const owner = await resolveCartOwner(params);
  if (!owner) {
    throw new Error('Cart session not found.');
  }

  const quantity = Number.isFinite(params.quantity) ? Math.max(1, Math.trunc(params.quantity)) : 1;
  const { product, variant } = await ensureProductVariant(params.locale, params.productId, params.variantId);

  if (variant.stockQuantity <= 0) {
    throw new Error('Selected variant is out of stock.');
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const ownerCondition =
      owner.kind === 'user' ? 'user_id = $1 AND guest_session_id IS NULL' : 'guest_session_id = $1 AND user_id IS NULL';
    const ownerValue = owner.kind === 'user' ? owner.userId : owner.guestSessionId;

    const existingResult = await client.query<DbCartItemRow>(
      `
        SELECT id, product_id, variant_id, quantity, unit_price
        FROM mill_commerce.cart_items
        WHERE ${ownerCondition}
          AND product_id = $2
          AND variant_id = $3
        LIMIT 1
        FOR UPDATE;
      `,
      [ownerValue, product.id, variant.id],
    );

    const existing = existingResult.rows[0];
    const nextQuantity = Math.min(
      existing ? existing.quantity + quantity : quantity,
      Math.max(variant.stockQuantity, 1),
    );

    if (existing) {
      await client.query(
        `
          UPDATE mill_commerce.cart_items
          SET quantity = $2,
              unit_price = $3,
              updated_at = NOW()
          WHERE id = $1;
        `,
        [existing.id, nextQuantity, variant.price],
      );
    } else if (owner.kind === 'user') {
      await client.query(
        `
          INSERT INTO mill_commerce.cart_items (user_id, product_id, variant_id, quantity, unit_price)
          VALUES ($1, $2, $3, $4, $5);
        `,
        [owner.userId, product.id, variant.id, nextQuantity, variant.price],
      );
    } else {
      await client.query(
        `
          INSERT INTO mill_commerce.cart_items (guest_session_id, product_id, variant_id, quantity, unit_price)
          VALUES ($1, $2, $3, $4, $5);
        `,
        [owner.guestSessionId, product.id, variant.id, nextQuantity, variant.price],
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  return getCart(params);
}

export async function updateCartItemQuantity(params: {
  locale: AppLocale;
  sessionToken?: string;
  guestToken?: string;
  itemId: string;
  quantity: number;
}): Promise<CommerceCart> {
  const owner = await resolveCartOwner(params);
  if (!owner) {
    throw new Error('Cart session not found.');
  }

  const quantity = Math.max(0, Math.trunc(params.quantity));
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const itemResult = await client.query<DbCartItemRow>(
      `
        SELECT id, product_id, variant_id, quantity, unit_price
        FROM mill_commerce.cart_items
        WHERE id = $1
          AND (
            ($2::uuid IS NOT NULL AND user_id = $2)
            OR ($3::uuid IS NOT NULL AND guest_session_id = $3)
          )
        LIMIT 1
        FOR UPDATE;
      `,
      [params.itemId, owner.userId ?? null, owner.guestSessionId ?? null],
    );

    const item = itemResult.rows[0];
    if (!item) {
      throw new Error('Cart item not found.');
    }

    if (quantity === 0) {
      await client.query(`DELETE FROM mill_commerce.cart_items WHERE id = $1;`, [params.itemId]);
    } else {
      const { variant } = await ensureProductVariant(params.locale, item.product_id, item.variant_id);
      const nextQuantity = Math.min(quantity, Math.max(variant.stockQuantity, 1));

      await client.query(
        `
          UPDATE mill_commerce.cart_items
          SET quantity = $2,
              unit_price = $3,
              updated_at = NOW()
          WHERE id = $1;
        `,
        [params.itemId, nextQuantity, variant.price],
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  return getCart(params);
}

export async function removeCartItem(params: {
  locale: AppLocale;
  sessionToken?: string;
  guestToken?: string;
  itemId: string;
}): Promise<CommerceCart> {
  return updateCartItemQuantity({
    ...params,
    quantity: 0,
  });
}
