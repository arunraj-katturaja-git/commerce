import { readdir, readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.join(__dirname, 'sql');

async function ensureMigrationTable() {
  await pool.query(`CREATE SCHEMA IF NOT EXISTS mill_commerce;`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS mill_commerce.schema_migrations (
      id BIGSERIAL PRIMARY KEY,
      filename VARCHAR(255) NOT NULL UNIQUE,
      executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function getExecutedMigrations(): Promise<Set<string>> {
  const result = await pool.query<{ filename: string }>(
    `SELECT filename FROM mill_commerce.schema_migrations ORDER BY filename ASC;`,
  );

  return new Set(result.rows.map((row) => row.filename));
}

async function run() {
  await ensureMigrationTable();

  const entries = await readdir(migrationsDir, { withFileTypes: true });
  const sqlFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const executed = await getExecutedMigrations();

  for (const file of sqlFiles) {
    if (executed.has(file)) {
      console.log(`- Skipping ${file} (already applied)`);
      continue;
    }

    const absolutePath = path.join(migrationsDir, file);
    const sql = await readFile(absolutePath, 'utf8');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        `INSERT INTO mill_commerce.schema_migrations (filename) VALUES ($1);`,
        [file],
      );
      await client.query('COMMIT');
      console.log(`✓ Applied ${file}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  await pool.end();
}

run().catch(async (error) => {
  console.error('Migration run failed:', error);
  await pool.end();
  process.exit(1);
});
