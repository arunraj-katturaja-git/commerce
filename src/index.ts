import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initializeDatabase } from './config/database.js';
import { setupRoutes } from './routes/index.js';

dotenv.config();

const app = express();
const PORT = process.env.COMMERCE_PORT || 5001;

// Middleware
app.use(cors());
app.use(express.json());

// Initialize database and setup routes
async function bootstrap() {
  try {
    await initializeDatabase();
    console.log('✓ Database connected');
    
    setupRoutes(app);
    console.log('✓ Routes configured');
    
    app.listen(PORT, () => {
      console.log(`🛍️  Commerce API running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start commerce service:', error);
    process.exit(1);
  }
}

bootstrap();
