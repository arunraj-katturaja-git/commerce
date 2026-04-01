import crypto from 'crypto';
import type { QueryResult, QueryResultRow } from 'pg';
import { pool } from '../config/database.js';

export interface CommerceGuestSession {
  token: string;
  expiresAt: string;
}

export interface CommerceUserProfile {
  id: string;
  mobile: string;
  name?: string;
  isActive: boolean;
  lastLoginAt?: string;
}

export interface CommerceAuthSession {
  sessionToken: string;
  expiresAt: string;
  user: CommerceUserProfile;
}

interface DbUserRow {
  id: string;
  mobile: string;
  name: string | null;
  is_active: boolean;
  last_login_at: Date | null;
}

interface DbSessionRow {
  expires_at: Date;
  user_id: string;
  mobile: string;
  name: string | null;
  is_active: boolean;
  last_login_at: Date | null;
}

interface Queryable {
  query: <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ) => Promise<QueryResult<T>>;
}

const STATIC_DEV_OTP_CODE = process.env.STATIC_OTP_CODE ?? '1234';
const OTP_LENGTH = process.env.NODE_ENV === 'production' ? 6 : STATIC_DEV_OTP_CODE.length;
const OTP_TTL_MINUTES = Number.parseInt(process.env.OTP_TTL_MINUTES ?? '5', 10);
const SESSION_TTL_DAYS = Number.parseInt(process.env.SESSION_TTL_DAYS ?? '30', 10);
const GUEST_SESSION_TTL_DAYS = Number.parseInt(process.env.GUEST_SESSION_TTL_DAYS ?? '14', 10);

function addMinutes(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * 60_000);
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60_000);
}

function hashValue(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function generateOtpCode(): string {
  if (process.env.NODE_ENV !== 'production') {
    return STATIC_DEV_OTP_CODE;
  }

  return crypto.randomInt(0, 10 ** OTP_LENGTH).toString().padStart(OTP_LENGTH, '0');
}

export function getOtpLength(): number {
  return OTP_LENGTH;
}

export function isValidOtpCode(code: string): boolean {
  return new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code);
}

function toIsoString(value: Date | null | undefined): string | undefined {
  return value ? value.toISOString() : undefined;
}

function mapUser(row: DbUserRow): CommerceUserProfile {
  return {
    id: row.id,
    mobile: row.mobile,
    name: row.name ?? undefined,
    isActive: row.is_active,
    lastLoginAt: toIsoString(row.last_login_at),
  };
}

export function normalizeMobile(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  const digits = trimmed.replace(/\D/g, '');

  if (digits.length === 10) {
    return `+91${digits}`;
  }

  if (digits.length === 12 && digits.startsWith('91')) {
    return `+${digits}`;
  }

  if (trimmed.startsWith('+') && digits.length >= 11 && digits.length <= 15) {
    return `+${digits}`;
  }

  return null;
}

async function findUserByMobile(db: Queryable, mobile: string): Promise<DbUserRow | null> {
  const result = await db.query<DbUserRow>(
    `
      SELECT id, mobile, name, is_active, last_login_at
      FROM mill_commerce.users
      WHERE mobile = $1
      LIMIT 1;
    `,
    [mobile],
  );

  return result.rows[0] ?? null;
}

async function createUserIfMissing(db: Queryable, mobile: string): Promise<DbUserRow> {
  const existing = await findUserByMobile(db, mobile);
  if (existing) {
    return existing;
  }

  const result = await db.query<DbUserRow>(
    `
      INSERT INTO mill_commerce.users (mobile)
      VALUES ($1)
      RETURNING id, mobile, name, is_active, last_login_at;
    `,
    [mobile],
  );

  return result.rows[0];
}

async function touchUserLogin(db: Queryable, userId: string): Promise<void> {
  await db.query(
    `
      UPDATE mill_commerce.users
      SET last_login_at = NOW(), updated_at = NOW()
      WHERE id = $1;
    `,
    [userId],
  );
}

async function mergeGuestCartIntoUser(db: Queryable, userId: string, guestSessionId: string): Promise<void> {
  await db.query(
    `
      UPDATE mill_commerce.cart_items
      SET user_id = $1,
          guest_session_id = NULL,
          updated_at = NOW()
      WHERE guest_session_id = $2;
    `,
    [userId, guestSessionId],
  );
}

export async function createGuestSession(): Promise<CommerceGuestSession> {
  const token = randomToken();
  const expiresAt = addDays(new Date(), GUEST_SESSION_TTL_DAYS);

  await pool.query(
    `
      INSERT INTO mill_commerce.guest_sessions (guest_token_hash, expires_at)
      VALUES ($1, $2);
    `,
    [hashValue(token), expiresAt],
  );

  return {
    token,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function requestOtp(mobile: string, purpose = 'login'): Promise<{ expiresAt: string; code?: string }> {
  const code = generateOtpCode();
  const expiresAt = addMinutes(new Date(), OTP_TTL_MINUTES);

  await pool.query(
    `
      INSERT INTO mill_commerce.otp_codes (mobile, code_hash, purpose, expires_at)
      VALUES ($1, $2, $3, $4);
    `,
    [mobile, hashValue(code), purpose, expiresAt],
  );

  return {
    expiresAt: expiresAt.toISOString(),
    ...(process.env.NODE_ENV === 'production' ? {} : { code }),
  };
}

export async function verifyOtp(params: {
  mobile: string;
  code: string;
  purpose?: string;
  guestToken?: string;
}): Promise<CommerceAuthSession> {
  const { mobile, code, purpose = 'login', guestToken } = params;

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const otpResult = await client.query<{
      id: string;
      code_hash: string;
      expires_at: Date;
      attempt_count: number;
      max_attempts: number;
      verified_at: Date | null;
    }>(
      `
        SELECT id, code_hash, expires_at, attempt_count, max_attempts, verified_at
        FROM mill_commerce.otp_codes
        WHERE mobile = $1
          AND purpose = $2
          AND verified_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE;
      `,
      [mobile, purpose],
    );

    const otpRow = otpResult.rows[0];

    if (!otpRow) {
      throw new Error('OTP not found. Please request a new code.');
    }

    if (otpRow.expires_at.getTime() < Date.now()) {
      throw new Error('OTP expired. Please request a new code.');
    }

    if (otpRow.attempt_count >= otpRow.max_attempts) {
      throw new Error('Too many OTP attempts. Please request a new code.');
    }

    if (otpRow.code_hash !== hashValue(code)) {
      await client.query(
        `
          UPDATE mill_commerce.otp_codes
          SET attempt_count = attempt_count + 1
          WHERE id = $1;
        `,
        [otpRow.id],
      );
      throw new Error('Invalid OTP code.');
    }

    await client.query(
      `
        UPDATE mill_commerce.otp_codes
        SET verified_at = NOW()
        WHERE id = $1;
      `,
      [otpRow.id],
    );

    let user = await createUserIfMissing(client, mobile);
    await touchUserLogin(client, user.id);
    user = (await findUserByMobile(client, mobile)) ?? user;

    if (guestToken) {
      const guestResult = await client.query<{ id: string; expires_at: Date }>(
        `
          SELECT id, expires_at
          FROM mill_commerce.guest_sessions
          WHERE guest_token_hash = $1
          LIMIT 1
          FOR UPDATE;
        `,
        [hashValue(guestToken)],
      );

      const guestSession = guestResult.rows[0];
      if (guestSession && guestSession.expires_at.getTime() >= Date.now()) {
        await mergeGuestCartIntoUser(client, user.id, guestSession.id);
      }
    }

    const sessionToken = randomToken();
    const expiresAt = addDays(new Date(), SESSION_TTL_DAYS);

    await client.query(
      `
        INSERT INTO mill_commerce.sessions (user_id, session_token_hash, expires_at, last_seen_at)
        VALUES ($1, $2, $3, NOW());
      `,
      [user.id, hashValue(sessionToken), expiresAt],
    );

    await client.query('COMMIT');

    return {
      sessionToken,
      expiresAt: expiresAt.toISOString(),
      user: mapUser(user),
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function getSessionFromToken(sessionToken: string): Promise<CommerceAuthSession | null> {
  const result = await pool.query<DbSessionRow>(
    `
      SELECT
        s.expires_at,
        u.id AS user_id,
        u.mobile,
        u.name,
        u.is_active,
        u.last_login_at
      FROM mill_commerce.sessions s
      JOIN mill_commerce.users u ON u.id = s.user_id
      WHERE s.session_token_hash = $1
        AND s.expires_at > NOW()
      LIMIT 1;
    `,
    [hashValue(sessionToken)],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  await pool.query(
    `
      UPDATE mill_commerce.sessions
      SET last_seen_at = NOW()
      WHERE session_token_hash = $1;
    `,
    [hashValue(sessionToken)],
  );

  return {
    sessionToken,
    expiresAt: row.expires_at.toISOString(),
    user: mapUser({
      id: row.user_id,
      mobile: row.mobile,
      name: row.name,
      is_active: row.is_active,
      last_login_at: row.last_login_at,
    }),
  };
}

export async function logoutSession(sessionToken: string): Promise<void> {
  await pool.query(
    `
      DELETE FROM mill_commerce.sessions
      WHERE session_token_hash = $1;
    `,
    [hashValue(sessionToken)],
  );
}
