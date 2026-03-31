import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

export const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mill',
});

export async function initializeDatabase() {
  try {
    const client = await pool.connect();
    
    // Ensure schemas exist
    await client.query(`CREATE SCHEMA IF NOT EXISTS mill_commerce;`);
    await client.query(`CREATE SCHEMA IF NOT EXISTS mill_cms;`);
    
    console.log('✓ Schemas created/verified');
    
    client.release();
  } catch (error) {
    console.error('Database initialization failed:', error);
    throw error;
  }
}

export async function closeDatabase() {
  await pool.end();
}
