import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

export interface TestInvitationEmailInput {
  to: string;
  candidateName: string;
  testTitle: string;
  durationMinutes: number;
  instructions: string | null;
  expiresAt: Date;
  invitationUrl: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatExpiry(value: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(value);
}

function createSmtpTransport() {
  const { host, port, secure, user, pass, fromEmail } = env.smtp;

  if (!host) {
    throw new Error('SMTP is not configured: ask your administrator for SMTP_HOST.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP is not configured correctly: SMTP_PORT must be a valid port number.');
  }
  if (!fromEmail || !fromEmail.includes('@')) {
    throw new Error('SMTP sender is not configured: set SMTP_FROM_EMAIL to the approved Forge Loom sender address.');
  }
  if ((user && !pass) || (!user && pass)) {
    throw new Error('SMTP authentication is incomplete: configure both SMTP_USER and SMTP_PASS, or leave both empty for an unauthenticated relay.');
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    ...(user && pass ? { auth: { user, pass } } : {}),
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
}

function describeSmtpError(error: unknown): string {
  if (!error || typeof error !== 'object') return 'SMTP email delivery failed. Check the SMTP configuration.';

  const details = error as { code?: unknown; responseCode?: unknown; response?: unknown; message?: unknown };
  const code = typeof details.code === 'string' ? details.code : '';
  const responseCode = typeof details.responseCode === 'number' ? String(details.responseCode) : '';
  const response = typeof details.response === 'string' ? details.response : '';
  const message = typeof details.message === 'string' ? details.message : 'SMTP email delivery failed';
  const detail = response || message;
  const status = [responseCode, code].filter(Boolean).join(' / ');
  return `SMTP delivery failed${status ? ` (${status})` : ''}: ${detail}`.slice(0, 450);
}

/** Send a candidate invitation using the organisation-approved SMTP account. */
export async function sendTestInvitationEmail(input: TestInvitationEmailInput): Promise<void> {
  const name = escapeHtml(input.candidateName);
  const title = escapeHtml(input.testTitle);
  const instructions = input.instructions?.trim()
    ? `<p style="margin:16px 0 0;color:#475569;line-height:1.6"><strong>Instructions:</strong><br>${escapeHtml(input.instructions).replace(/\n/g, '<br>')}</p>`
    : '';
  const expires = formatExpiry(input.expiresAt);
  const link = escapeHtml(input.invitationUrl);
  const replyTo = env.smtp.replyTo || undefined;
  const html = `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a"><div style="max-width:600px;margin:32px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden"><div style="padding:24px 28px;background:#0f172a;color:#fff"><div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#bae6fd">Forge Loom</div><h1 style="margin:10px 0 0;font-size:24px">Assessment invitation</h1></div><div style="padding:28px"><p>Hello ${name},</p><p>You have been invited to take an assessment through Forge Loom.</p><div style="padding:18px;background:#f1f5f9;border-radius:12px"><h2 style="margin:0 0 12px;font-size:20px">${title}</h2><p style="margin:0;color:#475569">Duration: <strong>${input.durationMinutes} minutes</strong></p><p style="margin:8px 0 0;color:#475569">Invitation expires: <strong>${escapeHtml(expires)} IST</strong></p></div>${instructions}<p style="margin:24px 0"><a href="${link}" style="display:inline-block;padding:13px 20px;border-radius:9px;background:#2563eb;color:#fff;text-decoration:none;font-weight:bold">View invitation &amp; verify email</a></p><p style="font-size:13px;color:#64748b;line-height:1.6">This invitation is intended only for ${name}. Do not forward this link. Opening it confirms access to the email inbox; candidate registration and test access will follow in the next step.</p><p style="font-size:13px;color:#64748b;word-break:break-all">If the button does not work, copy this link:<br>${link}</p></div><div style="padding:18px 28px;background:#f8fafc;color:#64748b;font-size:12px">Forge Loom Assessment Team${replyTo ? ` · ${escapeHtml(replyTo)}` : ''}</div></div></body></html>`;
  const text = [
    `Hello ${input.candidateName},`,
    '',
    `You have been invited to take: ${input.testTitle}`,
    `Duration: ${input.durationMinutes} minutes`,
    `Invitation expires: ${expires} IST`,
    input.instructions ? `Instructions: ${input.instructions}` : '',
    '',
    `View invitation and verify email: ${input.invitationUrl}`,
    '',
    'This invitation is intended only for you. Do not forward this link.',
    'Candidate registration and test access will follow in the next step.',
  ].filter(Boolean).join('\n');

  const transporter = createSmtpTransport();
  try {
    await transporter.sendMail({
      from: env.smtp.fromEmail,
      to: input.to,
      ...(replyTo ? { replyTo } : {}),
      subject: `Invitation: ${input.testTitle.replace(/[\r\n]/g, ' ').trim()}`,
      html,
      text,
    });
  } catch (error) {
    throw new Error(describeSmtpError(error));
  } finally {
    transporter.close();
  }
}
