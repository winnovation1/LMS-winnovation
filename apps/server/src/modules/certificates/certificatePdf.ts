import QRCode from 'qrcode';
import PDFDocument from 'pdfkit';

export interface CertificatePdfParams {
  studentName: string;
  courseTitle: string;
  issuingBody: string;
  issuedAt: Date;
  /** Encoded in the QR code and printed in full at the bottom. */
  verifyUrl: string;
  /** Short reference printed under the QR code, e.g. "FL-1A2B-3C4D-5E6F". */
  reference?: string;
}

// Winnovation-branded landscape A4 certificate built with pdfkit vector shapes
// and standard fonts (no headless Chromium / Puppeteer runtime required).
// Every dynamic text element is fitted inside a fixed bounding box so long
// student names or course titles never overflow, overlap, or spill onto a
// second page.

const COLORS = {
  blue: '#0460FF',       // Winnovation primary blue
  blueDeep: '#1A4FB8',   // Winnovation logo deep blue
  orange: '#F7931E',     // Winnovation accent orange
  navy: '#1F2937',       // Headline dark slate
  ink: '#1F2937',
  muted: '#6B7280',      // Body gray
  line: '#E4E9F2',       // Frame border
  ruleLight: '#D5DCE8',  // Name underline
  tint: '#F8FBFE',       // Soft background tint
  blueSoft: '#EEF4FF',
  orangeSoft: '#FFF5EB',
};

const FONTS = {
  serifBold: 'Times-Bold',
  sans: 'Helvetica',
  sansBold: 'Helvetica-Bold',
  sansItalic: 'Helvetica-Oblique',
};

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlacedText extends Box {
  text: string;
  fontSize: number;
}

/** Where everything ended up — used by the tests to prove nothing overlaps. */
export interface CertificateLayout {
  page: { width: number; height: number };
  /** The inner frame: all content must stay inside it. */
  frame: Box;
  heading: PlacedText;
  name: PlacedText;
  course: PlacedText;
  date: PlacedText;
  issuer: PlacedText;
  qr: Box;
  scanLabel: PlacedText;
  reference: PlacedText | null;
  url: PlacedText;
}

type Doc = InstanceType<typeof PDFDocument>;

interface FitOptions {
  font: string;
  maxSize: number;
  minSize: number;
  width: number;
  /** Height available; text is centred vertically inside it. */
  height: number;
  characterSpacing?: number;
}

function fitText(
  doc: Doc,
  text: string,
  opts: FitOptions
): { text: string; size: number; height: number } {
  const measure = (value: string, size: number) => {
    doc.font(opts.font).fontSize(size);
    return doc.heightOfString(value, {
      width: opts.width,
      characterSpacing: opts.characterSpacing,
      lineGap: 0,
    });
  };

  for (let size = opts.maxSize; size >= opts.minSize; size -= 0.5) {
    const height = measure(text, size);
    if (height <= opts.height) return { text, size, height };
  }

  let shortened = text;
  while (shortened.length > 1) {
    shortened = shortened.slice(0, -1);
    const candidate = `${shortened.trimEnd()}…`;
    const height = measure(candidate, opts.minSize);
    if (height <= opts.height) return { text: candidate, size: opts.minSize, height };
  }
  return { text: '…', size: opts.minSize, height: measure('…', opts.minSize) };
}

function placeText(
  doc: Doc,
  raw: string,
  box: Box,
  opts: Omit<FitOptions, 'width' | 'height'> & { color: string; align?: 'center' | 'left' | 'right' }
): PlacedText {
  const text = raw.trim() || '—';
  const fitted = fitText(doc, text, { ...opts, width: box.width, height: box.height });
  const y = box.y + (box.height - fitted.height) / 2;
  doc
    .font(opts.font)
    .fontSize(fitted.size)
    .fillColor(opts.color)
    .text(fitted.text, box.x, y, {
      width: box.width,
      align: opts.align ?? 'center',
      characterSpacing: opts.characterSpacing,
      lineGap: 0,
    });
  return {
    text: fitted.text,
    fontSize: fitted.size,
    x: box.x,
    y,
    width: box.width,
    height: fitted.height,
  };
}

function centredBox(pageWidth: number, width: number, y: number, height: number): Box {
  return { x: (pageWidth - width) / 2, y, width, height };
}

function formatIssueDate(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function drawSwooshCorner(doc: Doc, W: number, H: number) {
  // Subtle top-right dot grid
  doc.save();
  doc.fillColor(COLORS.blue).fillOpacity(0.14);
  for (let gx = W - 260; gx < W - 36; gx += 14) {
    for (let gy = 36; gy < 170; gy += 14) {
      doc.circle(gx, gy, 1.1).fill();
    }
  }
  doc.restore();

  // Top-left Winnovation swoosh waves
  doc.save();
  doc
    .lineWidth(2.6)
    .strokeColor(COLORS.blue)
    .strokeOpacity(0.12)
    .moveTo(0, 145)
    .bezierCurveTo(65, 115, 115, 42, 235, 0)
    .stroke();
  doc
    .lineWidth(2.2)
    .strokeColor(COLORS.orange)
    .strokeOpacity(0.16)
    .moveTo(0, 122)
    .bezierCurveTo(55, 96, 102, 32, 205, 0)
    .stroke();
  doc
    .lineWidth(1.5)
    .strokeColor(COLORS.blue)
    .strokeOpacity(0.08)
    .moveTo(0, 100)
    .bezierCurveTo(46, 76, 86, 22, 174, 0)
    .stroke();

  // Bottom-right Winnovation swoosh waves
  doc
    .lineWidth(2.6)
    .strokeColor(COLORS.blue)
    .strokeOpacity(0.1)
    .moveTo(W, H - 155)
    .bezierCurveTo(W - 75, H - 122, W - 130, H - 45, W - 270, H)
    .stroke();
  doc
    .lineWidth(2.2)
    .strokeColor(COLORS.orange)
    .strokeOpacity(0.15)
    .moveTo(W, H - 130)
    .bezierCurveTo(W - 65, H - 102, W - 115, H - 35, W - 235, H)
    .stroke();
  doc.restore();
}

function drawWinnovationLogo(doc: Doc, x: number, y: number) {
  // Iconic dual swoosh wave mark (orange upper, deep blue lower)
  doc.save();
  doc
    .lineCap('round')
    .lineWidth(2.6)
    .strokeColor(COLORS.orange)
    .moveTo(x + 2, y + 18)
    .bezierCurveTo(x + 12, y + 15, x + 21, y + 7, x + 31, y + 2)
    .stroke();
  doc
    .lineCap('round')
    .lineWidth(2.6)
    .strokeColor(COLORS.blueDeep)
    .moveTo(x, y + 24)
    .bezierCurveTo(x + 12, y + 21, x + 23, y + 11, x + 35, y + 5)
    .stroke();
  doc.restore();

  // Wordmark: "Win" (deep blue) + "Novation" (orange)
  const textX = x + 42;
  doc.font(FONTS.sansBold).fontSize(17);
  const winWidth = doc.widthOfString('Win');
  doc.fillColor(COLORS.blueDeep).text('Win', textX, y + 6, { lineBreak: false });
  doc.fillColor(COLORS.orange).text('Novation', textX + winWidth, y + 6, { lineBreak: false });
}

function drawWinnovationSeal(doc: Doc, cx: number, cy: number, year: string) {
  doc.save();
  // Outer soft halo
  doc.fillColor(COLORS.blue).fillOpacity(0.08).circle(cx, cy, 41).fill();
  // Main blue ring
  doc.fillOpacity(1).fillColor(COLORS.blueDeep).circle(cx, cy, 36).fill();
  // Orange outer accent ring
  doc
    .lineWidth(2.6)
    .strokeColor(COLORS.orange)
    .circle(cx, cy, 34.5)
    .stroke();
  // Inner crisp white dashed ring
  doc
    .lineWidth(0.8)
    .strokeColor('#FFFFFF')
    .strokeOpacity(0.6)
    .circle(cx, cy, 31)
    .stroke();
  // White center badge
  doc.strokeOpacity(1).fillColor('#FFFFFF').circle(cx, cy, 23).fill();
  doc
    .lineWidth(0.7)
    .strokeColor(COLORS.blue)
    .strokeOpacity(0.25)
    .circle(cx, cy, 20.5)
    .stroke();
  doc.restore();

  // Mini swoosh inside seal
  doc.save();
  doc
    .lineCap('round')
    .lineWidth(1.8)
    .strokeColor(COLORS.orange)
    .moveTo(cx - 10, cy - 5)
    .bezierCurveTo(cx - 4, cy - 6, cx + 2, cy - 11, cx + 9, cy - 14)
    .stroke();
  doc
    .lineCap('round')
    .lineWidth(1.8)
    .strokeColor(COLORS.blueDeep)
    .moveTo(cx - 11, cy - 1)
    .bezierCurveTo(cx - 3, cy - 2, cx + 4, cy - 8, cx + 11, cy - 11)
    .stroke();
  doc.restore();

  doc
    .font(FONTS.sansBold)
    .fontSize(7)
    .fillColor(COLORS.navy)
    .text('VERIFIED', cx - 22, cy + 3, { width: 44, align: 'center', characterSpacing: 0.8 });
  doc
    .font(FONTS.sansBold)
    .fontSize(6.5)
    .fillColor(COLORS.orange)
    .text(year, cx - 22, cy + 12, { width: 44, align: 'center', characterSpacing: 1.2 });
}

function drawFrame(doc: Doc, width: number, height: number): Box {
  // Clean white canvas + soft corner tints
  doc.rect(0, 0, width, height).fill('#FFFFFF');
  doc.save();
  doc.fillColor(COLORS.blueSoft).fillOpacity(0.45).circle(width, 0, 220).fill();
  doc.fillColor(COLORS.orangeSoft).fillOpacity(0.55).circle(0, height, 200).fill();
  doc.restore();

  drawSwooshCorner(doc, width, height);

  // Outer frame
  const frame = { x: 26, y: 26, width: width - 52, height: height - 52 };
  doc
    .lineWidth(1)
    .strokeColor(COLORS.line)
    .roundedRect(frame.x, frame.y, frame.width, frame.height, 8)
    .stroke();

  // Subtle inner frame
  doc
    .save()
    .lineWidth(0.6)
    .strokeColor(COLORS.blue)
    .strokeOpacity(0.14)
    .roundedRect(frame.x + 5, frame.y + 5, frame.width - 10, frame.height - 10, 6)
    .stroke()
    .restore();

  // Top Winnovation gradient-style accent bar (Blue 58% + Orange 42%)
  const barY = frame.y;
  const blueW = frame.width * 0.58;
  doc.rect(frame.x + 3, barY, blueW - 3, 4).fill(COLORS.blue);
  doc.rect(frame.x + blueW, barY, frame.width - blueW - 3, 4).fill(COLORS.orange);

  // Bottom verification footer strip inside frame
  const stripH = 26;
  const stripY = frame.y + frame.height - stripH;
  doc.save();
  doc.fillColor(COLORS.tint).fillOpacity(0.95).rect(frame.x + 1, stripY, frame.width - 2, stripH - 1).fill();
  doc
    .lineWidth(0.6)
    .strokeColor(COLORS.line)
    .moveTo(frame.x, stripY)
    .lineTo(frame.x + frame.width, stripY)
    .stroke();
  doc.restore();

  return frame;
}

/** Lays out and draws the Winnovation-branded certificate onto `doc`'s current page. */
export function drawCertificate(
  doc: Doc,
  params: CertificatePdfParams,
  qrPng: Buffer
): CertificateLayout {
  const { width: W, height: H } = doc.page;
  const cx = W / 2;
  const frame = drawFrame(doc, W, H);

  // Header Left: WinNovation brand logo
  drawWinnovationLogo(doc, 54, 46);

  // Header Right: QR Code + Scan label + Reference (kept cleanly inside right corner)
  const qrSize = 82;
  const qr = { x: W - 54 - qrSize, y: 40, width: qrSize, height: qrSize };
  doc
    .lineWidth(0.8)
    .strokeColor(COLORS.line)
    .roundedRect(qr.x - 4, qr.y - 4, qrSize + 8, qrSize + 8, 5)
    .fillAndStroke('#FFFFFF', COLORS.line);
  doc.image(qrPng, qr.x, qr.y, { width: qrSize, height: qrSize });

  const labelBox = { x: qr.x - 16, y: qr.y + qrSize + 7, width: qrSize + 32, height: 10 };
  const scanLabel = placeText(doc, 'SCAN TO VERIFY', labelBox, {
    font: FONTS.sansBold,
    maxSize: 7.5,
    minSize: 6.5,
    characterSpacing: 1.2,
    color: COLORS.blueDeep,
  });
  const reference = params.reference
    ? placeText(
        doc,
        params.reference,
        { ...labelBox, y: labelBox.y + 11, height: 10 },
        {
          font: FONTS.sansBold,
          maxSize: 7.5,
          minSize: 6,
          color: COLORS.ink,
        }
      )
    : null;

  // Center Eyebrow + Title
  placeText(doc, 'WINNOVATION  ·  EDUCATION & TRAINING', centredBox(W, 420, 62, 14), {
    font: FONTS.sansBold,
    maxSize: 9,
    minSize: 7.5,
    characterSpacing: 2.2,
    color: COLORS.orange,
  });

  const heading = placeText(doc, 'CERTIFICATE', centredBox(W, 440, 82, 44), {
    font: FONTS.sansBold,
    maxSize: 38,
    minSize: 28,
    characterSpacing: 4,
    color: COLORS.navy,
  });

  placeText(doc, 'OF COMPLETION', centredBox(W, 340, 128, 16), {
    font: FONTS.sansBold,
    maxSize: 12,
    minSize: 9.5,
    characterSpacing: 4,
    color: COLORS.blue,
  });

  // Blue-to-orange accent rule below title
  doc.rect(cx - 42, 152, 48, 2.5).fill(COLORS.blue);
  doc.rect(cx + 6, 152, 36, 2.5).fill(COLORS.orange);

  // Recipient section
  placeText(doc, 'This is to proudly certify that', centredBox(W, 500, 168, 18), {
    font: FONTS.sans,
    maxSize: 12,
    minSize: 10,
    color: COLORS.muted,
  });

  const name = placeText(doc, params.studentName, centredBox(W, 620, 192, 54), {
    font: FONTS.sansBold,
    maxSize: 36,
    minSize: 18,
    color: COLORS.ink,
  });

  doc
    .lineWidth(1)
    .strokeColor(COLORS.ruleLight)
    .moveTo(cx - 190, 252)
    .lineTo(cx + 190, 252)
    .stroke();

  placeText(doc, 'has successfully completed the course', centredBox(W, 500, 262, 18), {
    font: FONTS.sans,
    maxSize: 12,
    minSize: 10,
    color: COLORS.muted,
  });

  const course = placeText(doc, params.courseTitle, centredBox(W, 640, 284, 52), {
    font: FONTS.sansBold,
    maxSize: 21,
    minSize: 11,
    color: COLORS.blue,
  });

  placeText(
    doc,
    'fulfilling all program requirements and demonstrating the knowledge and practical skills required for its successful completion.',
    centredBox(W, 580, 342, 30),
    {
      font: FONTS.sans,
      maxSize: 10.5,
      minSize: 8.5,
      color: COLORS.muted,
    }
  );

  // Footer: Date of Issue (left), Winnovation Seal (center), Issued By (right)
  const columnY = 424;
  const dateBox = { x: 80, y: columnY, width: 210, height: 28 };
  const issuerBox = { x: W - 290, y: columnY, width: 210, height: 28 };

  const date = placeText(doc, formatIssueDate(params.issuedAt), dateBox, {
    font: FONTS.sansBold,
    maxSize: 12,
    minSize: 8,
    color: COLORS.ink,
  });
  const issuer = placeText(doc, params.issuingBody, issuerBox, {
    font: FONTS.sansBold,
    maxSize: 12,
    minSize: 8,
    color: COLORS.ink,
  });

  for (const [box, label] of [
    [dateBox, 'DATE OF ISSUE'],
    [issuerBox, 'ISSUED BY'],
  ] as const) {
    doc
      .lineWidth(0.9)
      .strokeColor(COLORS.navy)
      .strokeOpacity(0.6)
      .moveTo(box.x + 20, box.y + box.height + 5)
      .lineTo(box.x + box.width - 20, box.y + box.height + 5)
      .stroke();
    doc.strokeOpacity(1);
    placeText(
      doc,
      label,
      { x: box.x, y: box.y + box.height + 10, width: box.width, height: 12 },
      {
        font: FONTS.sansBold,
        maxSize: 8,
        minSize: 7,
        characterSpacing: 1.5,
        color: COLORS.muted,
      }
    );
  }

  drawWinnovationSeal(doc, cx, 444, String(params.issuedAt.getFullYear()));

  // Bottom strip: Verification URL (placed inside frame strip)
  const url = placeText(
    doc,
    `Winnovation · Greater Noida   |   Verify authenticity at ${params.verifyUrl}`,
    centredBox(W, frame.width - 40, frame.y + frame.height - 20, 14),
    {
      font: FONTS.sans,
      maxSize: 8,
      minSize: 6,
      color: COLORS.muted,
    }
  );

  return {
    page: { width: W, height: H },
    frame,
    heading,
    name,
    course,
    date,
    issuer,
    qr,
    scanLabel,
    reference,
    url,
  };
}

export interface RenderedCertificate {
  pdf: Buffer;
  layout: CertificateLayout;
  pageCount: number;
}

/** Renders the certificate and reports its layout (tests inspect both). */
export async function renderCertificatePdf(
  params: CertificatePdfParams,
  options: { compress?: boolean } = {}
): Promise<RenderedCertificate> {
  const qrPng = await QRCode.toBuffer(params.verifyUrl, {
    width: 360,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: COLORS.navy, light: '#FFFFFF' },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 0,
      compress: options.compress ?? true,
      bufferPages: true,
      info: {
        Title: `Winnovation Certificate — ${params.courseTitle}`,
        Author: params.issuingBody,
        Subject: `Awarded to ${params.studentName}`,
      },
    });
    const chunks: Buffer[] = [];
    let layout: CertificateLayout | null = null;
    let pageCount = 0;
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve({ pdf: Buffer.concat(chunks), layout: layout!, pageCount }));
    doc.on('error', reject);

    try {
      layout = drawCertificate(doc, params, qrPng);
      pageCount = doc.bufferedPageRange().count;
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export async function generateCertificatePdf(params: CertificatePdfParams): Promise<Buffer> {
  return (await renderCertificatePdf(params)).pdf;
}
