import nodemailer from 'nodemailer';

export interface EmailSendResult {
  configured: boolean;
  sent: boolean;
  reason?: string;
}

function parseSenderAddress(rawFrom: string, fallbackUser: string): string {
  const trimmed = rawFrom.trim();
  const angleMatch = trimmed.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (angleMatch && angleMatch[1]) {
    return angleMatch[1].trim();
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return trimmed;
  }
  return fallbackUser;
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || '587');
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const rawFrom = (process.env.SMTP_FROM || '').trim();
  const fromAddress = parseSenderAddress(rawFrom, user);
  const fromName = (process.env.SMTP_FROM_NAME || '').trim() || 'SplitNest';
  const secure =
    process.env.SMTP_SECURE === 'true' || (!process.env.SMTP_SECURE && port === 465);

  const isPlaceholder = (v: string) => !v || v.startsWith('MY_');
  const configured =
    !isPlaceholder(host) && !isPlaceholder(user) && !isPlaceholder(pass) && Boolean(fromAddress) && port > 0;

  return { host, port, user, pass, fromAddress, fromName, secure, configured };
}

export function isEmailConfigured(): boolean {
  return getSmtpConfig().configured;
}

export function getMissingEmailSecrets(): string[] {
  const missing: string[] = [];
  if (!(process.env.SMTP_HOST || '').trim()) missing.push('SMTP_HOST');
  if (!(process.env.SMTP_PORT || '').trim()) missing.push('SMTP_PORT');
  if (!(process.env.SMTP_USER || '').trim()) missing.push('SMTP_USER');
  if (!(process.env.SMTP_PASS || '').trim()) missing.push('SMTP_PASS');
  return missing;
}

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmailHtml(params: {
  preheader: string;
  badge: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const { preheader, badge, heading, bodyHtml, ctaLabel, ctaUrl, footerNote } = params;
  const safeCtaUrl = ctaUrl ? escapeHtml(ctaUrl) : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color:#0f172a;padding:24px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.02em;">
                    SplitNest
                  </td>
                  <td align="right" style="color:#94a3b8;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">
                    ${escapeHtml(badge)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;font-weight:700;color:#0f172a;">
                ${escapeHtml(heading)}
              </h1>
              <div style="font-size:14px;line-height:1.65;color:#334155;">
                ${bodyHtml}
              </div>

              ${
                ctaLabel && safeCtaUrl
                  ? `<div style="margin:28px 0 20px 0;">
                      <a href="${safeCtaUrl}" target="_blank" rel="noopener noreferrer"
                        style="display:inline-block;background-color:#0f172a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 24px;border-radius:8px;">
                        ${escapeHtml(ctaLabel)}
                      </a>
                    </div>
                    <div style="margin-top:16px;padding:12px 14px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
                      <div style="font-size:11px;font-weight:600;color:#64748b;margin-bottom:4px;">Or copy and open this link in your browser:</div>
                      <div style="font-size:12px;color:#0f172a;word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;">
                        ${safeCtaUrl}
                      </div>
                    </div>`
                  : ''
              }
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 32px;font-size:12px;line-height:1.5;color:#64748b;">
              ${
                footerNote
                  ? `<div style="margin-bottom:8px;">${escapeHtml(footerNote)}</div>`
                  : ''
              }
              <div>Sent securely by SplitNest Shared Accommodation Expense Management.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendEmail(options: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailSendResult> {
  const cfg = getSmtpConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      sent: false,
      reason: 'SMTP email credentials (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS) are not configured yet.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
    });

    await transporter.sendMail({
      from: {
        name: cfg.fromName,
        address: cfg.fromAddress,
      },
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });

    return { configured: true, sent: true };
  } catch (err) {
    return {
      configured: true,
      sent: false,
      reason: `SMTP delivery failed: ${(err as Error).message}`,
    };
  }
}

export async function sendActivationEmail(params: {
  to: string;
  fullName: string;
  accountRole: 'ROOM_ADMIN' | 'ROOM_MEMBER';
  activationUrl: string;
}): Promise<EmailSendResult> {
  const roleLabel = params.accountRole === 'ROOM_ADMIN' ? 'Room Admin' : 'Room Member';
  const safeName = escapeHtml(params.fullName);
  const safeRole = escapeHtml(roleLabel);

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 14px 0;">
      Welcome to <strong>SplitNest</strong>. Your <strong>${safeRole}</strong> account has been created and needs email verification before you can access your shared room dashboard.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
      <tr>
        <td style="padding:14px 16px;font-size:13px;color:#334155;">
          <div><strong>Account Email:</strong> ${escapeHtml(params.to)}</div>
          <div style="margin-top:4px;"><strong>Assigned Role:</strong> ${safeRole}</div>
          <div style="margin-top:4px;"><strong>Link Validity:</strong> 24 hours</div>
        </td>
      </tr>
    </table>
    <p style="margin:0;">Click the button below to activate your account immediately.</p>
  `;

  return sendEmail({
    to: params.to,
    subject: 'Activate your SplitNest account',
    text: `Hello ${params.fullName},\n\nWelcome to SplitNest! Your ${roleLabel} account (${params.to}) is ready to activate.\n\nOpen this link within 24 hours to activate your account:\n${params.activationUrl}\n\nIf you did not create this account, you can safely ignore this email.`,
    html: buildEmailHtml({
      preheader: `Activate your SplitNest ${roleLabel} account`,
      badge: 'Account Activation',
      heading: 'Verify your email to activate SplitNest',
      bodyHtml,
      ctaLabel: 'Activate SplitNest Account',
      ctaUrl: params.activationUrl,
      footerNote: 'This activation link expires in 24 hours. If you did not register on SplitNest, please ignore this email.',
    }),
  });
}

export async function sendWelcomeVerifiedEmail(params: {
  to: string;
  fullName: string;
  accountRole: 'ROOM_ADMIN' | 'ROOM_MEMBER';
  appUrl: string;
}): Promise<EmailSendResult> {
  const roleLabel = params.accountRole === 'ROOM_ADMIN' ? 'Room Admin' : 'Room Member';
  const safeName = escapeHtml(params.fullName);

  const nextStep =
    params.accountRole === 'ROOM_ADMIN'
      ? 'Create your shared room, share your 8-character invite code or send member email invitations, and upload your Payment QR.'
      : 'Accept your Room Admin invitation (or enter your room invite code) and upload your Payment QR code for instant roommate settlements.';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 14px 0;">
      Your email address has been verified and your SplitNest <strong>${escapeHtml(roleLabel)}</strong> account is now active.
    </p>
    <p style="margin:0;">${escapeHtml(nextStep)}</p>
  `;

  return sendEmail({
    to: params.to,
    subject: 'Your SplitNest account is active',
    text: `Hello ${params.fullName},\n\nYour SplitNest ${roleLabel} account is now active.\n\nNext step: ${nextStep}\n\nOpen SplitNest: ${params.appUrl}`,
    html: buildEmailHtml({
      preheader: 'Your SplitNest account is active',
      badge: 'Account Ready',
      heading: 'Welcome aboard SplitNest',
      bodyHtml,
      ctaLabel: 'Open SplitNest',
      ctaUrl: params.appUrl,
    }),
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  resetUrl: string;
}): Promise<EmailSendResult> {
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(params.fullName)}</strong>,</p>
    <p style="margin:0 0 14px 0;">
      We received a request to reset the password for your SplitNest account (<strong>${escapeHtml(params.to)}</strong>).
    </p>
    <p style="margin:0;">Use the button below within <strong>1 hour</strong> to choose a new password.</p>
  `;

  return sendEmail({
    to: params.to,
    subject: 'Reset your SplitNest password',
    text: `Hello ${params.fullName},\n\nWe received a request to reset your SplitNest password. Open this link within 1 hour to set a new password:\n${params.resetUrl}\n\nIf you did not request a password reset, you can safely ignore this email.`,
    html: buildEmailHtml({
      preheader: 'Reset your SplitNest password',
      badge: 'Security',
      heading: 'Password reset request',
      bodyHtml,
      ctaLabel: 'Reset Password',
      ctaUrl: params.resetUrl,
      footerNote: 'For your security, this link expires in 1 hour. If you did not request this, no changes were made.',
    }),
  });
}

export async function sendRoomInvitationEmail(params: {
  to: string;
  invitedName: string;
  inviterName: string;
  groupName: string;
  addressLabel: string;
  inviteCode: string;
  joinUrl: string;
}): Promise<EmailSendResult> {
  const safeInvitee = escapeHtml(params.invitedName || 'there');
  const safeInviter = escapeHtml(params.inviterName);
  const safeGroup = escapeHtml(params.groupName);
  const safeAddress = escapeHtml(params.addressLabel);
  const safeCode = escapeHtml(params.inviteCode);

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${safeInvitee}</strong>,</p>
    <p style="margin:0 0 16px 0;">
      <strong>${safeInviter}</strong> invited you to join <strong>${safeGroup}</strong>${safeAddress ? ` (${safeAddress})` : ''} on SplitNest to track shared groceries, household expenses, and settlements together.
    </p>
    <div style="margin:20px 0;padding:18px;background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;text-align:center;">
      <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.08em;">Room Invite Code</div>
      <div style="margin-top:6px;font-size:24px;font-weight:700;letter-spacing:0.18em;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;">
        ${safeCode}
      </div>
    </div>
    <p style="margin:0;">Register or sign in as a <strong>Room Member</strong> using this email address to accept directly, or click below to join with the invite code.</p>
  `;

  return sendEmail({
    to: params.to,
    subject: `${params.inviterName} invited you to join "${params.groupName}" on SplitNest`,
    text: `Hello ${params.invitedName || 'there'},\n\n${params.inviterName} invited you to join "${params.groupName}" on SplitNest.\n\nRoom Invite Code: ${params.inviteCode}\nJoin link: ${params.joinUrl}`,
    html: buildEmailHtml({
      preheader: `Join ${params.groupName} on SplitNest`,
      badge: 'Room Invitation',
      heading: `You're invited to ${params.groupName}`,
      bodyHtml,
      ctaLabel: 'Join Room on SplitNest',
      ctaUrl: params.joinUrl,
      footerNote: 'After joining, upload your Payment QR code and UPI ID in Profile so roommates can pay you directly.',
    }),
  });
}

export async function sendExpenseSplitNotificationEmail(params: {
  to: string;
  memberName: string;
  payerName: string;
  groupName: string;
  title: string;
  categoryName: string;
  totalAmountInr: string;
  memberShareInr: string;
  expenseDate: string;
  statusLabel: string;
  appUrl: string;
}): Promise<EmailSendResult> {
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(params.memberName)}</strong>,</p>
    <p style="margin:0 0 16px 0;">
      An expense in <strong>${escapeHtml(params.groupName)}</strong> has an update for your share (<strong>${escapeHtml(params.statusLabel)}</strong>).
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:8px;border-collapse:collapse;">
      <tr style="background-color:#f8fafc;">
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Expense</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:700;color:#0f172a;" align="right">${escapeHtml(params.title)}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Category &amp; Date</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;" align="right">${escapeHtml(params.categoryName)} · ${escapeHtml(params.expenseDate)}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Paid By</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;" align="right">${escapeHtml(params.payerName)} (${escapeHtml(params.totalAmountInr)})</td>
      </tr>
      <tr style="background-color:#f8fafc;">
        <td style="padding:12px 14px;font-size:13px;font-weight:700;color:#0f172a;">Your Share</td>
        <td style="padding:12px 14px;font-size:16px;font-weight:700;color:#b91c1c;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;" align="right">${escapeHtml(params.memberShareInr)}</td>
      </tr>
    </table>
  `;

  return sendEmail({
    to: params.to,
    subject: `${params.title} (${params.statusLabel}) — Your share ${params.memberShareInr}`,
    text: `Hello ${params.memberName},\n\nExpense: ${params.title} (${params.categoryName})\nDate: ${params.expenseDate}\nPaid by: ${params.payerName} (${params.totalAmountInr})\nStatus: ${params.statusLabel}\nYour Share: ${params.memberShareInr}\n\nOpen SplitNest to review or pay via UPI: ${params.appUrl}`,
    html: buildEmailHtml({
      preheader: `${params.title} — Your share is ${params.memberShareInr}`,
      badge: params.statusLabel,
      heading: `Expense share update: ${params.title}`,
      bodyHtml,
      ctaLabel: 'Review & Pay in SplitNest',
      ctaUrl: params.appUrl,
    }),
  });
}

export async function sendSettlementNotificationEmail(params: {
  to: string;
  recipientName: string;
  counterpartyName: string;
  groupName: string;
  amountInr: string;
  paymentMethod: string;
  referenceNote: string;
  kind: 'MARKED_PAID' | 'CONFIRMED' | 'DISPUTED';
  appUrl: string;
}): Promise<EmailSendResult> {
  const isMarked = params.kind === 'MARKED_PAID';
  const isConfirmed = params.kind === 'CONFIRMED';

  const heading = isMarked
    ? `${params.counterpartyName} marked ${params.amountInr} as paid`
    : isConfirmed
    ? `${params.counterpartyName} confirmed receipt of ${params.amountInr}`
    : `${params.counterpartyName} requested clarification on ${params.amountInr}`;

  const summary = isMarked
    ? `${params.counterpartyName} recorded a settlement payment to you in ${params.groupName}. Please verify your bank/UPI app and confirm receipt in SplitNest.`
    : isConfirmed
    ? `${params.counterpartyName} confirmed receiving your payment in ${params.groupName}. Your room balance has been updated.`
    : `${params.counterpartyName} marked this payment as not received yet in ${params.groupName}. Please check your UPI transaction reference and coordinate with them.`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(params.recipientName)}</strong>,</p>
    <p style="margin:0 0 16px 0;">${escapeHtml(summary)}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:8px;border-collapse:collapse;">
      <tr style="background-color:#f8fafc;">
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Amount</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:15px;font-weight:700;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;" align="right">${escapeHtml(params.amountInr)}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Method</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;" align="right">${escapeHtml(params.paymentMethod)}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;font-size:12px;color:#64748b;">Reference</td>
        <td style="padding:10px 14px;font-size:13px;color:#334155;" align="right">${escapeHtml(params.referenceNote || '—')}</td>
      </tr>
    </table>
  `;

  return sendEmail({
    to: params.to,
    subject: heading,
    text: `Hello ${params.recipientName},\n\n${summary}\nAmount: ${params.amountInr}\nMethod: ${params.paymentMethod}\nReference: ${params.referenceNote || '—'}\n\nOpen SplitNest: ${params.appUrl}`,
    html: buildEmailHtml({
      preheader: heading,
      badge: isConfirmed ? 'Receipt Confirmed' : isMarked ? 'Confirm Receipt' : 'Needs Review',
      heading,
      bodyHtml,
      ctaLabel: isMarked ? 'Confirm Payment in SplitNest' : 'Open Settlements',
      ctaUrl: params.appUrl,
    }),
  });
}
