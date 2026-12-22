import { connectPrisma, disconnectPrisma } from '../config/prisma.js';
import { regenerateCertificatePdf } from '../modules/certificates/certificate.service.js';

// EXPLICIT, one certificate at a time: re-renders the stored PDF of an
// existing certificate so its QR code uses the current PUBLIC_VERIFY_BASE_URL
// (e.g. certificates issued while it pointed at http://localhost:5173).
//
//   npx tsx src/scripts/regenerateCertificatePdf.ts <certificateId>            # dry run
//   npx tsx src/scripts/regenerateCertificatePdf.ts <certificateId> --confirm  # replace the PDF
//
// What it keeps: the same certificate record, token, issue date, course
// title, issuer and Cloudinary key. Old printed/downloaded copies keep
// verifying, because /verify/<token> looks the token up, not the file.
// What it changes: only the stored PDF file (overwritten in place). It never
// creates, updates or deletes a database row, and never touches any other
// certificate. Without --confirm it uploads nothing.
//
// Run it against the intended environment only: it uses this server's
// DATABASE_URL and Cloudinary credentials.

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const confirm = args.includes('--confirm');
  const ids = args.filter((a) => !a.startsWith('--'));
  if (ids.length !== 1) {
    console.error(
      'Usage: npx tsx src/scripts/regenerateCertificatePdf.ts <certificateId> [--confirm]'
    );
    process.exit(2);
  }
  const certificateId = ids[0]!;

  await connectPrisma();
  try {
    const result = await regenerateCertificatePdf(certificateId, { dryRun: !confirm });
    console.log(`Certificate   ${result.certificateId}`);
    console.log(`Issued        ${result.issuedAt.toISOString()} (unchanged)`);
    console.log(`Storage key   ${result.pdfKey} (unchanged)`);
    console.log(`QR / link     ${result.verifyUrl}`);
    console.log(
      result.uploaded
        ? 'Done: the stored PDF was replaced. Download links signed from now on serve the new file.'
        : 'Dry run: nothing was uploaded. Re-run with --confirm to replace the stored PDF.'
    );
  } finally {
    await disconnectPrisma();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error('Regeneration failed:', error instanceof Error ? error.message : error);
    process.exit(1);
  });
