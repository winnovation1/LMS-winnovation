// `npm run db:migrate` — applies pending Prisma migrations to the database in
// DATABASE_URL. The Prisma CLI only reads `.env`, but this project keeps its
// settings in apps/server/.env.local (see config/env.ts), so load that first.
import { spawnSync } from 'node:child_process';
import '../config/env.js';

const url = process.env.DATABASE_URL ?? '';
const host = url.replace(/^[^@]*@/, '').split(/[/?]/)[0] || '(not set)';
console.log(`Applying migrations to ${host} …`);

const result = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: process.env,
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
