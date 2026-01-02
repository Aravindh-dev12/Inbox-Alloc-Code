import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import dotenv from 'dotenv';
dotenv.config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run() {
  const m1 = fs.readFileSync(path.join(__dirname, '..', 'migrations', '001_init.sql'), 'utf-8');
  const m2 = fs.readFileSync(path.join(__dirname, '..', 'migrations', '002_seed.sql'), 'utf-8');

  const client = await pool.connect();
  try {
    console.log('Running migration 001_init.sql ...');
    await client.query(m1);
    console.log('Running migration 002_seed.sql ...');
    await client.query(m2);
    console.log('Migrations applied.');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
