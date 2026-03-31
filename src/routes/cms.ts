import { Router } from 'express';
import {
  getBanners,
  getFaqs,
  getHomePageContent,
  getSiteSettings,
  normalizeLocale,
} from '../services/strapi.js';

const router = Router();

router.get('/site-settings', async (req, res) => {
  try {
    const locale = normalizeLocale(req.query.locale);
    const settings = await getSiteSettings(locale);
    res.json({ success: true, data: settings, meta: { locale } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch site settings';
    res.status(500).json({ success: false, error: message });
  }
});

// Backward-compatible alias for older callers.
router.get('/settings', async (req, res) => {
  try {
    const locale = normalizeLocale(req.query.locale);
    const settings = await getSiteSettings(locale);
    res.json({ success: true, data: settings, meta: { locale } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch site settings';
    res.status(500).json({ success: false, error: message });
  }
});

router.get('/home-page', async (req, res) => {
  try {
    const locale = normalizeLocale(req.query.locale);
    const homePage = await getHomePageContent(locale);
    res.json({ success: true, data: homePage, meta: { locale } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch home page';
    res.status(500).json({ success: false, error: message });
  }
});

router.get('/banners', async (req, res) => {
  try {
    const locale = normalizeLocale(req.query.locale);
    const banners = await getBanners(locale);
    res.json({
      success: true,
      data: banners,
      meta: {
        locale,
        count: banners.length,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch banners';
    res.status(500).json({ success: false, error: message });
  }
});

router.get('/faqs', async (req, res) => {
  try {
    const locale = normalizeLocale(req.query.locale);
    const topic =
      typeof req.query.topic === 'string' && req.query.topic.trim()
        ? req.query.topic.trim()
        : undefined;
    const faqs = await getFaqs(locale, topic);
    res.json({
      success: true,
      data: faqs,
      meta: {
        locale,
        topic: topic ?? null,
        count: faqs.length,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch FAQs';
    res.status(500).json({ success: false, error: message });
  }
});

export default router;
