import nodemailer from 'nodemailer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '..');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REQUIRED_ENV = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'];

const BRAND = {
  name: 'Visiting Card Scanner',
  tagline: 'Smart Business Contact Management',
  supportEmail: process.env.SUPPORT_EMAIL || 'support@company.com',
  website: process.env.COMPANY_WEBSITE || 'www.company.com',
  appUrl: process.env.APP_URL || '',
};

let cachedTransport = null;

export function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_RE.test(email.trim());
}

export function smtpStatus() {
  const missing = REQUIRED_ENV.filter((k) => !process.env[k]);
  return { ok: missing.length === 0, missing };
}

export function isSmtpConfigured() {
  return smtpStatus().ok;
}

export function getSmtpDebugInfo() {
  return {
    host: process.env.SMTP_HOST || null,
    port: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : null,
    user: process.env.SMTP_USER || null,
    from: process.env.MAIL_FROM || null,
    passLength: process.env.SMTP_PASS ? process.env.SMTP_PASS.replace(/\s+/g, '').length : 0,
    missing: smtpStatus().missing,
  };
}

function buildTransport() {
  const status = smtpStatus();
  if (!status.ok) {
    throw new Error(`SMTP not configured — missing env: ${status.missing.join(', ')}`);
  }
  if (cachedTransport) return cachedTransport;

  const port = Number(process.env.SMTP_PORT);
  // Gmail app passwords are displayed with spaces ("xxxx xxxx xxxx xxxx"); strip them so
  // copy-paste mistakes don't silently produce a 535 auth failure.
  const pass = String(process.env.SMTP_PASS || '').replace(/\s+/g, '');

  cachedTransport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user: process.env.SMTP_USER, pass },
  });
  return cachedTransport;
}

export async function verifyTransport() {
  const status = smtpStatus();
  if (!status.ok) {
    console.warn('[email] smtp NOT configured — missing:', status.missing.join(', '));
    return { ok: false, error: `Missing env: ${status.missing.join(', ')}` };
  }
  try {
    const transport = buildTransport();
    await transport.verify();
    console.log(
      '[email] smtp verified ✓ host=%s port=%s user=%s from=%s',
      process.env.SMTP_HOST,
      process.env.SMTP_PORT,
      process.env.SMTP_USER,
      process.env.MAIL_FROM
    );
    return { ok: true };
  } catch (err) {
    console.error('[email] smtp verify FAILED:', err.message, err.code ? `(${err.code})` : '');
    return { ok: false, error: err.message, code: err.code };
  }
}

function resolveAttachmentPath(imagePath) {
  if (!imagePath) return null;
  if (path.isAbsolute(imagePath) && fs.existsSync(imagePath)) return imagePath;
  const abs = path.resolve(BACKEND_ROOT, imagePath);
  return fs.existsSync(abs) ? abs : null;
}

export async function sendCardReceivedMail(card, toEmail) {
  if (!isValidEmail(toEmail)) {
    throw new Error(`Invalid recipient email: ${toEmail}`);
  }

  const transport = buildTransport();
  const greetingName = (card.fullName || 'there').trim();

  const ctaUrl =
    BRAND.appUrl && card._id
      ? `${BRAND.appUrl.replace(/\/$/, '')}/cards/${card._id}`
      : BRAND.appUrl || '#';

  const text = `Hello ${greetingName},

Thank you for connecting with us.

We have successfully received and securely stored your visiting card information in our database.

Your contact details have been organized and are now available for future communication and networking opportunities.

We appreciate your connection and look forward to staying in touch.

Best Regards,
${BRAND.name} Team

---------------------------------------
${BRAND.name}
${BRAND.tagline}
${BRAND.supportEmail}
${BRAND.website}
---------------------------------------`;

  const html = buildCardReceivedHtml({ greetingName, ctaUrl });

  const attachmentPath = resolveAttachmentPath(card.imagePath);
  const attachments = attachmentPath
    ? [{ filename: card.filename, path: attachmentPath, cid: 'visiting-card-image' }]
    : [];

  if (!attachmentPath) {
    console.warn('[email] attachment file not found, sending without it:', card.imagePath);
  }

  console.log('[email] sending to %s (card=%s)', toEmail, card._id?.toString?.() || '?');

  const info = await transport.sendMail({
    from: process.env.MAIL_FROM,
    to: toEmail,
    subject: 'We Received Your Visiting Card',
    text,
    html,
    attachments,
  });

  console.log(
    '[email] sent successfully messageId=%s response=%s accepted=%j rejected=%j',
    info.messageId,
    info.response,
    info.accepted,
    info.rejected
  );

  return info;
}

export async function sendRawTestMail(toEmail) {
  if (!isValidEmail(toEmail)) {
    throw new Error(`Invalid recipient email: ${toEmail}`);
  }
  const transport = buildTransport();
  console.log('[email] sending TEST to', toEmail);
  const info = await transport.sendMail({
    from: process.env.MAIL_FROM,
    to: toEmail,
    subject: '[Test] Visiting Card Scanner SMTP check',
    text: 'If you can read this, Nodemailer + SMTP are working end-to-end.',
  });
  console.log('[email] test sent messageId=%s response=%s', info.messageId, info.response);
  return info;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildCardReceivedHtml({ greetingName, ctaUrl }) {
  const safeCta = ctaUrl && ctaUrl !== '#' ? escapeHtml(ctaUrl) : '#';
  const name = escapeHtml(greetingName);
  const brandName = escapeHtml(BRAND.name);
  const tagline = escapeHtml(BRAND.tagline);
  const support = escapeHtml(BRAND.supportEmail);
  const website = escapeHtml(BRAND.website);
  const websiteHref = /^https?:\/\//i.test(BRAND.website)
    ? escapeHtml(BRAND.website)
    : `https://${escapeHtml(BRAND.website)}`;

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>We Received Your Visiting Card</title>
  <!--[if mso]>
    <style type="text/css">
      table, td, div, p, a { font-family: Arial, Helvetica, sans-serif !important; }
    </style>
  <![endif]-->
  <style>
    @media only screen and (max-width: 620px) {
      .container { width: 100% !important; max-width: 100% !important; }
      .px-32 { padding-left: 22px !important; padding-right: 22px !important; }
      .py-40 { padding-top: 32px !important; padding-bottom: 32px !important; }
      .hero-title { font-size: 22px !important; line-height: 1.3 !important; }
      .hero-sub { font-size: 14px !important; }
      .brand { font-size: 18px !important; }
      .cta a { display: block !important; width: 100% !important; box-sizing: border-box !important; }
      .footer-grid td { display: block !important; width: 100% !important; padding: 6px 0 !important; }
    }
    @media (prefers-color-scheme: dark) {
      .bg-page { background-color: #0f1115 !important; }
    }
    a { color: #2563eb; }
  </style>
</head>
<body class="bg-page" style="margin:0;padding:0;background-color:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#eef2f7;">
    Hi ${name} — your visiting card has been received and securely stored.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#eef2f7;">
    <tr>
      <td align="center" style="padding:36px 16px;">

        <!-- TOP BAR / LOGO -->
        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">
          <tr>
            <td align="center" style="padding-bottom:14px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" valign="middle" width="44" height="44" style="width:44px;height:44px;background:linear-gradient(135deg,#2563eb 0%,#1e40af 100%);background-color:#2563eb;border-radius:12px;font-size:18px;line-height:44px;color:#ffffff;font-weight:800;letter-spacing:0.5px;">VC</td>
                  <td style="width:12px;">&nbsp;</td>
                  <td valign="middle" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;font-weight:700;color:#0f172a;letter-spacing:0.2px;">
                    ${brandName}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>

        <!-- MAIN CARD -->
        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 12px 36px rgba(15,23,42,0.08);border:1px solid #e5e9f2;">

          <!-- HERO -->
          <tr>
            <td class="px-32 py-40" style="background:linear-gradient(135deg,#1e3a8a 0%,#2563eb 55%,#3b82f6 100%);background-color:#2563eb;padding:44px 32px;text-align:center;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="padding-bottom:14px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;background-color:rgba(255,255,255,0.15);border:1px solid rgba(255,255,255,0.25);border-radius:50%;font-size:30px;line-height:64px;color:#ffffff;font-weight:700;">
                          ✓
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td align="center" class="hero-title" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:26px;font-weight:800;color:#ffffff;letter-spacing:0.2px;padding-bottom:8px;line-height:1.25;">
                    We Received Your Visiting Card
                  </td>
                </tr>
                <tr>
                  <td align="center" class="hero-sub" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;color:rgba(255,255,255,0.92);line-height:1.55;max-width:440px;">
                    Your contact details are now securely stored in our network directory.
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- BODY -->
          <tr>
            <td class="px-32" style="padding:36px 32px 8px 32px;">
              <p style="margin:0 0 16px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.65;color:#0f172a;">
                Hello <strong style="color:#0f172a;">${name}</strong>,
              </p>
              <p style="margin:0 0 14px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.65;color:#334155;">
                Thank you for connecting with us.
              </p>
              <p style="margin:0 0 14px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.65;color:#334155;">
                We have successfully received and securely stored your visiting card information in our database.
              </p>
              <p style="margin:0 0 14px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.65;color:#334155;">
                Your contact details have been organized and are now available for future communication and networking opportunities.
              </p>
              <p style="margin:0 0 24px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.65;color:#334155;">
                We appreciate your connection and look forward to staying in touch.
              </p>
            </td>
          </tr>

          <!-- INFO CARD -->
          <tr>
            <td class="px-32" style="padding:0 32px 8px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:linear-gradient(180deg,#f8fafc 0%,#f1f5f9 100%);border:1px solid #e2e8f0;border-radius:14px;">
                <tr>
                  <td style="padding:18px 22px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle" width="40" style="width:40px;">
                          <div style="width:36px;height:36px;background:linear-gradient(135deg,#2563eb,#1e40af);border-radius:9px;color:#ffffff;text-align:center;line-height:36px;font-weight:800;font-size:14px;">✓</div>
                        </td>
                        <td valign="middle" style="padding-left:12px;">
                          <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:700;color:#0f172a;">
                            Card Securely Stored
                          </div>
                          <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;color:#64748b;margin-top:2px;">
                            A copy of your card is attached to this email for your reference.
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- CTA -->
          <tr>
            <td class="px-32 cta" align="center" style="padding:28px 32px 8px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
                <tr>
                  <td align="center" style="border-radius:10px;background:linear-gradient(135deg,#2563eb 0%,#1e40af 100%);background-color:#2563eb;box-shadow:0 6px 18px rgba(37,99,235,0.35);">
                    <a href="${safeCta}" target="_blank" style="display:inline-block;padding:14px 36px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;letter-spacing:0.3px;">
                      View My Profile
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- SIGN OFF -->
          <tr>
            <td class="px-32" style="padding:24px 32px 8px 32px;">
              <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#334155;">
                Best Regards,<br/>
                <strong style="color:#0f172a;">${brandName} Team</strong>
              </p>
            </td>
          </tr>

          <!-- DIVIDER -->
          <tr>
            <td class="px-32" style="padding:24px 32px 0 32px;">
              <div style="height:1px;background-color:#e5e9f2;line-height:1px;font-size:1px;">&nbsp;</div>
            </td>
          </tr>

          <!-- COMPANY INFO + CONTACT DETAILS -->
          <tr>
            <td class="px-32" style="padding:24px 32px 28px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="footer-grid">
                <tr>
                  <td valign="top" style="width:50%;padding-right:16px;">
                    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:700;color:#64748b;letter-spacing:1px;text-transform:uppercase;margin-bottom:8px;">
                      About
                    </div>
                    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#0f172a;margin-bottom:4px;">
                      ${brandName}
                    </div>
                    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;color:#475569;line-height:1.55;">
                      ${tagline}
                    </div>
                  </td>
                  <td valign="top" style="width:50%;padding-left:16px;">
                    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:700;color:#64748b;letter-spacing:1px;text-transform:uppercase;margin-bottom:8px;">
                      Contact
                    </div>
                    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;color:#475569;line-height:1.8;">
                      <a href="mailto:${support}" style="color:#2563eb;text-decoration:none;">${support}</a><br/>
                      <a href="${websiteHref}" target="_blank" style="color:#2563eb;text-decoration:none;">${website}</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- FOOTER STRIP -->
          <tr>
            <td style="background-color:#0f172a;padding:18px 32px;text-align:center;">
              <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;color:#cbd5e1;letter-spacing:0.3px;">
                © ${new Date().getFullYear()} ${brandName} · ${tagline}
              </div>
            </td>
          </tr>
        </table>

        <!-- LEGAL -->
        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">
          <tr>
            <td align="center" style="padding:18px 16px 0 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;color:#94a3b8;line-height:1.6;">
              You're receiving this because your visiting card was scanned and saved by ${brandName}.
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
}
