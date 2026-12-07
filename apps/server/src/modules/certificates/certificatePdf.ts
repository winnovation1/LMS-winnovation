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

// Isolated so the layout can change without touching the issuance flow
// around it — same seam pattern as the payment/session integrations.
//
// One landscape A4 page, built only from pdfkit's standard fonts and vector
// shapes (no extra assets or dependencies). Every text element is placed in a
// fixed box and shrunk (then, as a last resort, shortened with "…") until it
// fits, so long names and course titles can never overflow, overlap other
// elements or spill onto a second page. Deliberately no signature, seal or
// accreditation claim: only what the record actually says.

const COLORS = {
  navy: '#14306E',
  blue: '#2161F5',
  ink: '#15213D',
  muted: '#5B6B86',
  gold: '#B8954A',
  goldLight: '#E6D3A3',
  wash: '#F7F9FF',
  watermark: '#E9EFFC',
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
  /** The inner (gold) frame: all content must stay inside it. */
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

/**
 * Largest font size at which `text` fits the box (wrapping allowed while it
 * stays within the height). If even the minimum size is too big, the text is
 * shortened with an ellipsis until it fits.
 */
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

/** Draws fitted text centred in `box` and reports where it went. */
function placeText(
  doc: Doc,
  raw: string,
  box: Box,
  opts: Omit<FitOptions, 'width' | 'height'> & { color: string }
): PlacedText {
  const text = raw.trim() || '—';
  const fitted = fitText(doc, text, { ...opts, width: box.width, height: box.height });
  const y = box.y + (box.height - fitted.height) / 2;
  doc.font(opts.font).fontSize(fitted.size).fillColor(opts.color).text(fitted.text, box.x, y, {
    width: box.width,
    align: 'center',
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

function drawFrame(doc: Doc, width: number, height: number): Box {
  // Soft page wash and a faint decorative watermark ring behind the text.
  doc.rect(0, 0, width, height).fill(COLORS.wash);
  doc.lineWidth(1).strokeColor(COLORS.watermark);
  doc.circle(width / 2, height / 2 + 10, 170).stroke();
  doc.circle(width / 2, height / 2 + 10, 158).stroke();

  // Navy outer frame, gold inner frame.
  doc
    .lineWidth(3)
    .strokeColor(COLORS.navy)
    .rect(18, 18, width - 36, height - 36)
    .stroke();
  const frame = { x: 27, y: 27, width: width - 54, height: height - 54 };
  doc
    .lineWidth(0.8)
    .strokeColor(COLORS.gold)
    .rect(frame.x, frame.y, frame.width, frame.height)
    .stroke();

  // Gold corner brackets with a small diamond at each corner.
  const inset = 36;
  const arm = 34;
  doc.lineWidth(1.6).strokeColor(COLORS.gold);
  const corners: [number, number, number, number][] = [
    [inset, inset, 1, 1],
    [width - inset, inset, -1, 1],
    [inset, height - inset, 1, -1],
    [width - inset, height - inset, -1, -1],
  ];
  for (const [x, y, dx, dy] of corners) {
    doc
      .moveTo(x, y + dy * arm)
      .lineTo(x, y)
      .lineTo(x + dx * arm, y)
      .stroke();
    const d = 3.5;
    doc
      .moveTo(x + dx * 7, y + dy * 7 - d)
      .lineTo(x + dx * 7 + d, y + dy * 7)
      .lineTo(x + dx * 7, y + dy * 7 + d)
      .lineTo(x + dx * 7 - d, y + dy * 7)
      .closePath()
      .fill(COLORS.gold);
  }
  return frame;
}

function drawDivider(doc: Doc, centreX: number, y: number, halfWidth: number) {
  doc.lineWidth(0.8).strokeColor(COLORS.gold);
  doc
    .moveTo(centreX - halfWidth, y)
    .lineTo(centreX - 9, y)
    .stroke();
  doc
    .moveTo(centreX + 9, y)
    .lineTo(centreX + halfWidth, y)
    .stroke();
  const d = 4;
  doc
    .moveTo(centreX, y - d)
    .lineTo(centreX + d, y)
    .lineTo(centreX, y + d)
    .lineTo(centreX - d, y)
    .closePath()
    .fill(COLORS.gold);
}

/** Lays out and draws the certificate onto `doc`'s current page. */
export function drawCertificate(
  doc: Doc,
  params: CertificatePdfParams,
  qrPng: Buffer
): CertificateLayout {
  const { width: W, height: H } = doc.page;
  const cx = W / 2;
  const frame = drawFrame(doc, W, H);

  // Brand: "FORGE LMS", centred as one unit.
  doc.font(FONTS.sansBold).fontSize(15);
  const forgeWidth = doc.widthOfString('FORGE', { characterSpacing: 1.5 });
  doc.font(FONTS.sans).fontSize(9.5);
  const lmsWidth = doc.widthOfString('LMS', { characterSpacing: 1.5 });
  const brandX = cx - (forgeWidth + 5 + lmsWidth) / 2;
  doc.font(FONTS.sansBold).fontSize(15).fillColor(COLORS.blue).text('FORGE', brandX, 50, {
    characterSpacing: 1.5,
    lineBreak: false,
  });
  doc
    .font(FONTS.sans)
    .fontSize(9.5)
    .fillColor(COLORS.muted)
    .text('LMS', brandX + forgeWidth + 5, 54.5, {
      characterSpacing: 1.5,
      lineBreak: false,
    });

  const heading = placeText(doc, 'CERTIFICATE', centredBox(W, 560, 78, 46), {
    font: FONTS.serifBold,
    maxSize: 42,
    minSize: 30,
    characterSpacing: 7,
    color: COLORS.navy,
  });
  placeText(doc, 'OF COMPLETION', centredBox(W, 400, 128, 16), {
    font: FONTS.sansBold,
    maxSize: 12,
    minSize: 10,
    characterSpacing: 5,
    color: COLORS.gold,
  });
  drawDivider(doc, cx, 157, 130);

  placeText(doc, 'This is to certify that', centredBox(W, 500, 170, 18), {
    font: FONTS.sansItalic,
    maxSize: 12.5,
    minSize: 11,
    color: COLORS.muted,
  });
  const name = placeText(doc, params.studentName, centredBox(W, 640, 192, 58), {
    font: FONTS.serifBold,
    maxSize: 38,
    minSize: 18,
    color: COLORS.ink,
  });
  doc
    .lineWidth(0.8)
    .strokeColor(COLORS.goldLight)
    .moveTo(cx - 200, 258)
    .lineTo(cx + 200, 258)
    .stroke();

  placeText(doc, 'has successfully completed the course', centredBox(W, 500, 266, 18), {
    font: FONTS.sansItalic,
    maxSize: 12.5,
    minSize: 11,
    color: COLORS.muted,
  });
  const course = placeText(doc, params.courseTitle, centredBox(W, 640, 288, 56), {
    font: FONTS.sansBold,
    maxSize: 22,
    minSize: 11,
    color: COLORS.navy,
  });

  // Footer: date and issuer over gold rules, QR code on the right.
  const columnY = 404;
  const dateBox = { x: 92, y: columnY, width: 196, height: 30 };
  const issuerBox = { x: 312, y: columnY, width: 236, height: 30 };
  const date = placeText(doc, formatIssueDate(params.issuedAt), dateBox, {
    font: FONTS.sansBold,
    maxSize: 13,
    minSize: 8,
    color: COLORS.ink,
  });
  const issuer = placeText(doc, params.issuingBody, issuerBox, {
    font: FONTS.sansBold,
    maxSize: 13,
    minSize: 8,
    color: COLORS.ink,
  });
  for (const [box, label] of [
    [dateBox, 'DATE OF ISSUE'],
    [issuerBox, 'ISSUED BY'],
  ] as const) {
    doc
      .lineWidth(0.8)
      .strokeColor(COLORS.gold)
      .moveTo(box.x + 18, box.y + box.height + 6)
      .lineTo(box.x + box.width - 18, box.y + box.height + 6)
      .stroke();
    placeText(
      doc,
      label,
      { x: box.x, y: box.y + box.height + 12, width: box.width, height: 12 },
      {
        font: FONTS.sansBold,
        maxSize: 8,
        minSize: 7,
        characterSpacing: 1.6,
        color: COLORS.muted,
      }
    );
  }

  const qrSize = 92;
  const qr = { x: W - 72 - qrSize, y: 366, width: qrSize, height: qrSize };
  doc
    .lineWidth(0.8)
    .strokeColor(COLORS.goldLight)
    .rect(qr.x - 5, qr.y - 5, qrSize + 10, qrSize + 10)
    .stroke();
  doc.image(qrPng, qr.x, qr.y, { width: qrSize, height: qrSize });
  const labelBox = { x: qr.x - 20, y: qr.y + qrSize + 9, width: qrSize + 40, height: 11 };
  const scanLabel = placeText(doc, 'SCAN TO VERIFY', labelBox, {
    font: FONTS.sansBold,
    maxSize: 8,
    minSize: 7,
    characterSpacing: 1.4,
    color: COLORS.navy,
  });
  const reference = params.reference
    ? placeText(
        doc,
        params.reference,
        { ...labelBox, y: labelBox.y + 13 },
        {
          font: FONTS.sans,
          maxSize: 7.5,
          minSize: 6.5,
          color: COLORS.muted,
        }
      )
    : null;

  const url = placeText(
    doc,
    `Verify this certificate at ${params.verifyUrl}`,
    centredBox(W, 560, 516, 12),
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
    // margin 0: pdfkit adds a page when text crosses the bottom margin, and
    // every element here is positioned explicitly inside the frame.
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 0,
      compress: options.compress ?? true,
      bufferPages: true,
      info: {
        Title: `Certificate of Completion — ${params.courseTitle}`,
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
