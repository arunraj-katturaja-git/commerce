import { Express } from 'express';
import productRoutes from './products.js';
import cartRoutes from './cart.js';
import orderRoutes from './orders.js';
import paymentRoutes from './payment.js';
import userRoutes from './users.js';
import cmsRoutes from './cms.js';
import docsRoutes from './docs.js';

export function setupRoutes(app: Express) {
  app.use('/api/docs', docsRoutes);

  // Commerce routes
  app.use('/api/products', productRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/payment', paymentRoutes);
  app.use('/api/users', userRoutes);

  // CMS routes (fetches from Strapi)
  app.use('/api/cms', cmsRoutes);

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'commerce' });
  });
}
