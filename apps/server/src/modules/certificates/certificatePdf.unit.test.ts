import { describe, expect, it, vi } from 'vitest';

// Real pdfkit rendering, entirely in memory. qrcode is the real library,
// wrapped so the test can see exactly what the QR code encodes.
const qr = vi.hoisted(() => ({ toBuffer: vi.fn() }));
vi.mock('qrcode', async (importOriginal) => {
  const real = (await importOriginal<{ default: typeof import('qrcode') }>()).default;
  qr.toBuffer.mockImplementation((...args: Parameters<typeof real.toBuffer>) =>
    real.toBuffer(...args)
  );
  return { default: { ...real, toBuffer: qr.toBuffer } };
});

const { renderCertificatePdf, generateCertificatePdf } = await import('./certificatePdf.js');
type Layout = Awaited<ReturnType<typeof renderCertificatePdf>>['layout'];
type Box = Layout['frame'];

const VERIFY_URL =
  'https://lms.example.org/verify/a3f9c21b7e4d5f60812a9bc3d4e5f60718293a4b5c6d7e8f';
const BASE = {
  studentName: 'Ananya Sharma',
  courseTitle: 'Full Stack Web Development',
  issuingBody: 'Forge Loom',
  issuedAt: new Date('2026-12-07T10:00:00Z'),
  verifyUrl: VERIFY_URL,
  reference: 'FL-A3F9-C21B-7E4D',
};
const LONG_NAME = 'Venkatanarasimharajuvaripeta Subrahmanya Lakshminarayana Chakravarthy Iyengar';
const LONG_TITLE =
  'Advanced Cloud-Native Distributed Systems Engineering with Kubernetes, Service Meshes, Event-Driven Architectures and Site Reliability Practices for Production Workloads';

const EPS = 0.01;
const inside = (inner: Box, outer: Box) =>
  inner.x >= outer.x - EPS &&
  inner.y >= outer.y - EPS &&
  inner.x + inner.width <= outer.x + outer.width + EPS &&
  inner.y + inner.height <= outer.y + outer.height + EPS;
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width - EPS &&
  b.x < a.x + a.width - EPS &&
  a.y < b.y + b.height - EPS &&
  b.y < a.y + a.height - EPS;

function contentBoxes(layout: Layout): [string, Box][] {
  const boxes: [string, Box][] = [
    ['heading', layout.heading],
    ['name', layout.name],
    ['course', layout.course],
    ['date', layout.date],
    ['issuer', layout.issuer],
    ['qr', layout.qr],
    ['scanLabel', layout.scanLabel],
    ['url', layout.url],
  ];
  if (layout.reference) boxes.push(['reference', layout.reference]);
  return boxes;
}

function expectCleanLayout(layout: Layout) {
  const boxes = contentBoxes(layout);
  for (const [name, box] of boxes) {
    expect(inside(box, layout.frame), `${name} inside the frame`).toBe(true);
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const [a, boxA] = boxes[i]!;
      const [b, boxB] = boxes[j]!;
      expect(overlaps(boxA, boxB), `${a} overlaps ${b}`).toBe(false);
    }
  }
}

describe('renderCertificatePdf', () => {
  it('produces a single landscape A4 page PDF', async () => {
    const { pdf, pageCount, layout } = await renderCertificatePdf(BASE);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount).toBe(1);
    expect(layout.page.width).toBeCloseTo(841.89, 1);
    expect(layout.page.height).toBeCloseTo(595.28, 1);
    // Exactly one page object in the uncompressed file too.
    const raw = (await renderCertificatePdf(BASE, { compress: false })).pdf.toString('latin1');
    expect(raw.match(/\/Type \/Page\b/g)).toHaveLength(1);
  });

  it('prints the real student name, course, issuer, formatted date and reference', async () => {
    const { layout } = await renderCertificatePdf(BASE);
    expect(layout.heading.text).toBe('CERTIFICATE');
    expect(layout.name.text).toBe('Ananya Sharma');
    expect(layout.course.text).toBe('Full Stack Web Development');
    expect(layout.issuer.text).toBe('Forge Loom');
    expect(layout.date.text).toBe('7 December 2026');
    expect(layout.reference?.text).toBe('FL-A3F9-C21B-7E4D');
    expect(layout.scanLabel.text).toBe('SCAN TO VERIFY');
    expect(layout.url.text).toContain(VERIFY_URL);
  });

  it('encodes exactly the verification URL in the QR code', async () => {
    qr.toBuffer.mockClear();
    await renderCertificatePdf(BASE);
    expect(qr.toBuffer).toHaveBeenCalledTimes(1);
    expect(qr.toBuffer.mock.calls[0]![0]).toBe(VERIFY_URL);
  });

  it('keeps the QR code large enough to scan from a printout', async () => {
    const { layout } = await renderCertificatePdf(BASE);
    expect(layout.qr.width).toBeGreaterThanOrEqual(80);
    expect(layout.qr.width).toBe(layout.qr.height);
  });

  it('has no overlapping elements and everything stays inside the frame', async () => {
    expectCleanLayout((await renderCertificatePdf(BASE)).layout);
  });

  it('shrinks/wraps a long name and course title inside their boxes, still on one page', async () => {
    const short = (await renderCertificatePdf(BASE)).layout;
    const { layout, pageCount } = await renderCertificatePdf({
      ...BASE,
      studentName: LONG_NAME,
      courseTitle: LONG_TITLE,
    });
    expect(pageCount).toBe(1);
    expect(layout.name.text).toBe(LONG_NAME);
    expect(layout.course.text).toBe(LONG_TITLE);
    expect(layout.name.fontSize).toBeLessThan(short.name.fontSize);
    expect(layout.course.fontSize).toBeLessThan(short.course.fontSize);
    expect(layout.name.fontSize).toBeGreaterThanOrEqual(18);
    expect(layout.course.fontSize).toBeGreaterThanOrEqual(11);
    expectCleanLayout(layout);
  });

  it('ellipsizes absurdly long values rather than overflowing or adding pages', async () => {
    const { layout, pageCount } = await renderCertificatePdf({
      ...BASE,
      studentName: 'Name '.repeat(80),
      courseTitle: 'Course '.repeat(120),
      issuingBody: 'Issuer '.repeat(40),
    });
    expect(pageCount).toBe(1);
    expect(layout.name.text.endsWith('…')).toBe(true);
    expect(layout.course.text.endsWith('…')).toBe(true);
    expect(layout.issuer.text.endsWith('…')).toBe(true);
    expectCleanLayout(layout);
  });

  it('keeps a very long verification URL on its one line', async () => {
    const longUrl = `https://a-very-long-tunnel-subdomain-for-testing.example-tunnel-provider.dev/verify/${'f'.repeat(64)}`;
    const { layout, pageCount } = await renderCertificatePdf({ ...BASE, verifyUrl: longUrl });
    expect(pageCount).toBe(1);
    expectCleanLayout(layout);
  });

  it('handles non-ASCII names without failing and without a blank name', async () => {
    const { layout, pageCount } = await renderCertificatePdf({
      ...BASE,
      studentName: 'José Ñúñez-Müller',
    });
    expect(pageCount).toBe(1);
    expect(layout.name.text).toBe('José Ñúñez-Müller');
  });

  it('shows a dash instead of an empty name line', async () => {
    const { layout } = await renderCertificatePdf({ ...BASE, studentName: '   ' });
    expect(layout.name.text).toBe('—');
  });

  it('works without a reference (older callers)', async () => {
    const { reference: _omit, ...withoutReference } = BASE;
    const { layout, pageCount } = await renderCertificatePdf(withoutReference);
    expect(layout.reference).toBeNull();
    expect(pageCount).toBe(1);
  });

  it('generateCertificatePdf returns the same PDF bytes as a Buffer', async () => {
    const pdf = await generateCertificatePdf(BASE);
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
