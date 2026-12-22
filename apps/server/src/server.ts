
import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectPrisma } from './config/prisma.js';
import { startCitadelWorker } from './jobs/citadelWorker.js';
import { startScoreWorker } from './jobs/scoreWorker.js';
import { verifyUrlSettings } from './modules/certificates/certificate.service.js';
import { describeVerifyUrlSetting } from './modules/certificates/verificationUrl.js';

async function main(): Promise<void> {
  await connectPrisma();

  // Both run in-process alongside the API for now.
  startCitadelWorker();
  startScoreWorker();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`Forge Loom API listening on port ${env.port}`);
    // Says where certificate QR codes point, or why issuing is disabled.
    console.log(describeVerifyUrlSetting(verifyUrlSettings()));
  });
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(
        `\nPort ${env.port} is already in use — another Forge Loom server is probably still running ` +
          '(another terminal, or a crashed `npm run dev`).\n' +
          `Stop it (Windows: \`npx kill-port ${env.port}\`) or set PORT in apps/server/.env.local, then start again.\n`
      );
      process.exit(1);
    }
    throw error;
  });
}

main().catch((error: unknown) => {
  const code = (error as { errorCode?: string; code?: string })?.errorCode;
  if (code === 'P1001' || code === 'P1002') {
    console.error(
      '\nFailed to start server: cannot reach the database in DATABASE_URL.\n' +
        '  • Check your internet connection — some college/office Wi-Fi blocks port 5432 (try a mobile hotspot).\n' +
        '  • Check the Neon project is active and the URL/password in apps/server/.env.local is current\n' +
        '    (it must end with ?sslmode=require).\n' +
        '  • Or use a local database: docker compose -f infra/docker-compose.yml up -d\n'
    );
  } else {
    console.error('Failed to start server', error);
  }
  process.exit(1);
});
