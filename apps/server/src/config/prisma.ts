import { PrismaClient } from '@prisma/client';
// Side-effect import: loads the right .env.* file before PrismaClient reads
// DATABASE_URL from process.env — same reason db.ts imports env.js.
import './env.js';

export const prisma = new PrismaClient();

export async function connectPrisma(retries = 5): Promise<void> {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await prisma.$connect();
      return;
    } catch (err) {
      if (attempt === retries) {
        throw err;
      }
      console.warn(`[db] Database not reachable yet (attempt ${attempt}/${retries}), retrying…`);
      // Back off briefly to let Neon auto-suspend wake cleanly on cold starts.
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}
