import { Router } from 'express';
import {
  createGuestSession,
  getSessionFromToken,
  getOtpLength,
  isValidOtpCode,
  logoutSession,
  normalizeMobile,
  requestOtp,
  verifyOtp,
} from '../services/auth.js';

const router = Router();

function getBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) {
    return null;
  }

  const [scheme, token] = authorizationHeader.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token?.trim()) {
    return null;
  }

  return token.trim();
}

router.post('/guest-session', async (_req, res) => {
  try {
    const session = await createGuestSession();
    res.status(201).json({ success: true, data: session });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create guest session';
    res.status(500).json({ success: false, error: message });
  }
});

router.post('/request-otp', async (req, res) => {
  const normalizedMobile = normalizeMobile(String(req.body?.mobile ?? ''));
  if (!normalizedMobile) {
    return res.status(400).json({ success: false, error: 'Valid mobile number is required.' });
  }

  try {
    const otp = await requestOtp(normalizedMobile, 'login');
    res.json({
      success: true,
      data: {
        mobile: normalizedMobile,
        expiresAt: otp.expiresAt,
        otpLength: getOtpLength(),
        ...(otp.code ? { code: otp.code } : {}),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to request OTP';
    res.status(500).json({ success: false, error: message });
  }
});

router.post('/verify-otp', async (req, res) => {
  const normalizedMobile = normalizeMobile(String(req.body?.mobile ?? ''));
  const code = String(req.body?.code ?? '').trim();
  const guestToken = typeof req.body?.guestToken === 'string' ? req.body.guestToken.trim() : undefined;

  if (!normalizedMobile) {
    return res.status(400).json({ success: false, error: 'Valid mobile number is required.' });
  }

  const otpLength = getOtpLength();

  if (!isValidOtpCode(code)) {
    return res
      .status(400)
      .json({ success: false, error: `A ${otpLength}-digit OTP code is required.` });
  }

  try {
    const session = await verifyOtp({
      mobile: normalizedMobile,
      code,
      guestToken,
      purpose: 'login',
    });

    res.json({ success: true, data: session });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to verify OTP';
    const statusCode =
      message.includes('Invalid OTP') ||
      message.includes('expired') ||
      message.includes('not found') ||
      message.includes('Too many OTP attempts')
        ? 400
        : 500;
    res.status(statusCode).json({ success: false, error: message });
  }
});

router.get('/session', async (req, res) => {
  const sessionToken = getBearerToken(req.header('authorization'));
  if (!sessionToken) {
    return res.status(401).json({ success: false, error: 'Authorization token is required.' });
  }

  try {
    const session = await getSessionFromToken(sessionToken);
    if (!session) {
      return res.status(401).json({ success: false, error: 'Session not found or expired.' });
    }

    res.json({ success: true, data: session });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch session';
    res.status(500).json({ success: false, error: message });
  }
});

router.post('/logout', async (req, res) => {
  const sessionToken = getBearerToken(req.header('authorization'));
  if (!sessionToken) {
    return res.status(401).json({ success: false, error: 'Authorization token is required.' });
  }

  try {
    await logoutSession(sessionToken);
    res.json({ success: true, data: { loggedOut: true } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to logout';
    res.status(500).json({ success: false, error: message });
  }
});

export default router;
