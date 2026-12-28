// `npm run db:migrate` — applies pending Prisma migrations to the database in
// DATABASE_URL. The Prisma CLI only reads `.env`, but this project keeps its
// settings in apps/server/.env.local (see config/env.ts), so load that first.
//
// Databases that were kept in sync with `prisma db push` have no migration
// history, so `migrate deploy` refuses them (P3005: "schema is not empty").
// In that case the older migrations are already reflected in the schema:
// they are marked as applied (baseline) and only the new ones run.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../config/env.js';

const NEW_MIGRATIONS = new Set([
  '20261211120000_batches_resources_submissions',
  '20261211130000_enrollment_request_notifications',
  '20261217100000_trainer_class_scheduling',
  '20261217213000_daily_class_mcq_quiz',
  '20261218233000_classwork_attendance_admin',
  '20261219120000_cohort_lifecycle',
  '20261220120000_classes_quizzes',
  '20261226150000_course_admin_workflow',
  '20261226170000_trainer_notices',
]);

function prisma(args: string[]): { status: number; output: string } {
  const result = spawnSync('npx', ['prisma', ...args], {
    env: process.env,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  process.stdout.write(output);
  return { status: result.status ?? 1, output };
}

const url = process.env.DATABASE_URL ?? '';
const host = url.replace(/^[^@]*@/, '').split(/[/?]/)[0] || '(not set)';
console.log(`Applying migrations to ${host} …`);

let result = prisma(['migrate', 'deploy']);

if (result.status !== 0 && result.output.includes('P3005')) {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../prisma/migrations');
  const older = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !NEW_MIGRATIONS.has(d.name))
    .map((d) => d.name)
    .sort();
  console.log(
    `\nThis database was set up with \`prisma db push\` (no migration history).\n` +
      `Marking the ${older.length} older migration(s) as already applied, then applying the new ones…\n`
  );
  for (const name of older) {
    const r = prisma(['migrate', 'resolve', '--applied', name]);
    if (r.status !== 0 && !r.output.includes('P3008')) process.exit(r.status);
  }
  result = prisma(['migrate', 'deploy']);
}

process.exit(result.status);