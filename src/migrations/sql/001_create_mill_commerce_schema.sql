CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS mill_commerce;

CREATE TABLE IF NOT EXISTS mill_commerce.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mobile VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(120),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mill_commerce.otp_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mobile VARCHAR(20) NOT NULL,
  code_hash VARCHAR(255) NOT NULL,
  purpose VARCHAR(50) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_codes_mobile ON mill_commerce.otp_codes (mobile);
CREATE INDEX IF NOT EXISTS idx_otp_codes_expires_at ON mill_commerce.otp_codes (expires_at);

CREATE TABLE IF NOT EXISTS mill_commerce.sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES mill_commerce.users(id) ON DELETE CASCADE,
  session_token_hash VARCHAR(255) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON mill_commerce.sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON mill_commerce.sessions (expires_at);

CREATE TABLE IF NOT EXISTS mill_commerce.guest_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_token_hash VARCHAR(255) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guest_sessions_expires_at ON mill_commerce.guest_sessions (expires_at);

CREATE TABLE IF NOT EXISTS mill_commerce.addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES mill_commerce.users(id) ON DELETE CASCADE,
  full_name VARCHAR(120) NOT NULL,
  mobile VARCHAR(20) NOT NULL,
  line1 VARCHAR(255) NOT NULL,
  line2 VARCHAR(255),
  city VARCHAR(120) NOT NULL,
  state VARCHAR(120) NOT NULL,
  postal_code VARCHAR(20) NOT NULL,
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON mill_commerce.addresses (user_id);

CREATE TABLE IF NOT EXISTS mill_commerce.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES mill_commerce.users(id) ON DELETE CASCADE,
  guest_session_id UUID REFERENCES mill_commerce.guest_sessions(id) ON DELETE CASCADE,
  product_id VARCHAR(100) NOT NULL,
  variant_id VARCHAR(100) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_cart_owner CHECK (
    (user_id IS NOT NULL AND guest_session_id IS NULL)
    OR (user_id IS NULL AND guest_session_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON mill_commerce.cart_items (user_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_guest_session_id ON mill_commerce.cart_items (guest_session_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_product_variant ON mill_commerce.cart_items (product_id, variant_id);

CREATE TABLE IF NOT EXISTS mill_commerce.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number VARCHAR(40) NOT NULL UNIQUE,
  user_id UUID REFERENCES mill_commerce.users(id) ON DELETE SET NULL,
  guest_session_id UUID REFERENCES mill_commerce.guest_sessions(id) ON DELETE SET NULL,
  status VARCHAR(40) NOT NULL,
  payment_status VARCHAR(40) NOT NULL,
  subtotal NUMERIC(10, 2) NOT NULL CHECK (subtotal >= 0),
  shipping_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
  discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
  address_snapshot JSONB NOT NULL,
  placed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_order_owner CHECK (
    user_id IS NOT NULL OR guest_session_id IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON mill_commerce.orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_guest_session_id ON mill_commerce.orders (guest_session_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON mill_commerce.orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON mill_commerce.orders (payment_status);

CREATE TABLE IF NOT EXISTS mill_commerce.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES mill_commerce.orders(id) ON DELETE CASCADE,
  product_id VARCHAR(100) NOT NULL,
  variant_id VARCHAR(100) NOT NULL,
  product_name VARCHAR(255) NOT NULL,
  variant_label VARCHAR(120) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
  line_total NUMERIC(10, 2) NOT NULL CHECK (line_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON mill_commerce.order_items (order_id);

CREATE TABLE IF NOT EXISTS mill_commerce.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES mill_commerce.orders(id) ON DELETE CASCADE,
  provider VARCHAR(50) NOT NULL,
  provider_payment_id VARCHAR(120),
  status VARCHAR(40) NOT NULL,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_order_id ON mill_commerce.payments (order_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON mill_commerce.payments (status);

CREATE TABLE IF NOT EXISTS mill_commerce.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES mill_commerce.users(id) ON DELETE SET NULL,
  event_type VARCHAR(80) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(120) NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_user_id ON mill_commerce.audit_logs (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_event_type ON mill_commerce.audit_logs (event_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON mill_commerce.audit_logs (entity_type, entity_id);
