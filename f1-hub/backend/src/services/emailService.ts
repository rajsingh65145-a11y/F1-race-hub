import nodemailer, { type Transporter } from 'nodemailer';
import { getEnvConfig } from '../config/env.js';

export interface PasswordResetEmailPayload {
  to: string;
  username?: string;
  otp: string;
  expiresInMinutes: number;
}

export interface EmailServiceAdapter {
  sendPasswordResetOtp(payload: PasswordResetEmailPayload): Promise<void>;
  verifyConfiguration(): Promise<boolean>;
}

export interface SmtpConfigSummary {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  from: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getSmtpConfigSummary(): SmtpConfigSummary {
  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass, smtpFrom } =
    getEnvConfig();

  const validPort =
    Number.isInteger(smtpPort) && smtpPort >= 1 && smtpPort <= 65535;
  const configured = Boolean(
    smtpHost && validPort && smtpUser && smtpPass && smtpFrom
  );

  return {
    configured,
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    from: smtpFrom,
  };
}

function createSmtpTransporter(): Transporter {
  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass } = getEnvConfig();
  const summary = getSmtpConfigSummary();

  if (!summary.configured) {
    throw new Error(
      'SMTP email service is not fully configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM.'
    );
  }

  return nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });
}

export function buildPasswordResetOtpEmailHtml(
  payload: PasswordResetEmailPayload
): string {
  const safeName = payload.username ? escapeHtml(payload.username) : 'Driver';
  const safeOtp = escapeHtml(payload.otp);
  const mins = payload.expiresInMinutes;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>F1 Race Hub · Password Reset Verification Code</title>
</head>
<body style="margin:0;padding:0;background-color:#0b0d12;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f3f4f6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0b0d12;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#141821;border:1px solid #262b36;border-radius:10px;overflow:hidden;">
          <tr>
            <td style="background-color:#e10600;padding:20px 28px;">
              <span style="display:inline-block;font-size:18px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#ffffff;">
                F1 RACE HUB
              </span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#ffffff;">
                Password Reset Verification
              </h1>
              <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#cbd5e1;">
                Hello ${safeName}, we received a request to reset the password for your F1 Race Hub account. Use the verification code below to continue:
              </p>
              <div style="margin:24px 0;padding:18px 20px;background-color:#0b0d12;border:1px solid #2f3646;border-radius:8px;text-align:center;">
                <span style="font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#ffffff;">
                  ${safeOtp}
                </span>
              </div>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#cbd5e1;">
                This code will expire in <strong style="color:#ffffff;">${mins} minutes</strong>.
              </p>
              <div style="margin-top:20px;padding:12px 14px;background-color:rgba(225,6,0,0.1);border-left:3px solid #e10600;border-radius:4px;">
                <p style="margin:0;font-size:13px;line-height:1.5;color:#fca5a5;">
                  <strong>Security Notice:</strong> Never share this verification code with anyone. F1 Race Hub staff will never ask you for this code. If you did not request a password reset, you can safely ignore this email.
                </p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;border-top:1px solid #262b36;font-size:12px;color:#64748b;text-align:center;">
              F1 Race Hub · Automated Security Notification
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildPasswordResetOtpEmailText(
  payload: PasswordResetEmailPayload
): string {
  const name = payload.username || 'Driver';
  return [
    'F1 RACE HUB - Password Reset Verification',
    '',
    `Hello ${name},`,
    '',
    'We received a request to reset the password for your F1 Race Hub account.',
    `Your verification code is: ${payload.otp}`,
    '',
    `This code expires in ${payload.expiresInMinutes} minutes.`,
    'Security Notice: Do not share this code with anyone. If you did not request a password reset, please ignore this email.',
  ].join('\n');
}

function parseSenderAddress(
  rawFrom: string,
  fallbackEmail: string
): { name: string; email: string } {
  const match = rawFrom.match(/^(?:"?([^"<]+)"?\s*)?<([^>]+)>$/);
  if (match && match[2]) {
    return {
      name: (match[1] ?? '').trim() || 'F1 Race Hub',
      email: match[2].trim(),
    };
  }
  if (rawFrom.includes('@')) {
    return { name: 'F1 Race Hub', email: rawFrom.trim() };
  }
  return { name: 'F1 Race Hub', email: fallbackEmail.trim() };
}

async function sendViaBrevoHttps(
  payload: PasswordResetEmailPayload
): Promise<void> {
  const { brevoApiKey, smtpFrom, smtpUser } = getEnvConfig();
  const sender = parseSenderAddress(smtpFrom, smtpUser);
  if (!sender.email) {
    throw Object.assign(new Error('Sender email is not configured.'), {
      code: 'SENDER_MISSING',
    });
  }

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': brevoApiKey,
    },
    body: JSON.stringify({
      sender,
      to: [{ email: payload.to, name: payload.username || 'Driver' }],
      subject: 'F1 Race Hub - Password Reset Verification Code',
      htmlContent: buildPasswordResetOtpEmailHtml(payload),
      textContent: buildPasswordResetOtpEmailText(payload),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw Object.assign(
      new Error(`Brevo API request failed with status ${response.status}`),
      { code: `BREVO_HTTP_${response.status}` }
    );
  }
}

async function sendViaEmailWebhook(
  payload: PasswordResetEmailPayload
): Promise<void> {
  const { emailWebhookUrl, emailWebhookSecret } = getEnvConfig();

  const response = await fetch(emailWebhookUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      secret: emailWebhookSecret,
      to: payload.to,
      subject: 'F1 Race Hub - Password Reset Verification Code',
      text: buildPasswordResetOtpEmailText(payload),
      html: buildPasswordResetOtpEmailHtml(payload),
    }),
    redirect: 'follow',
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw Object.assign(
      new Error(`Email webhook failed with status ${response.status}`),
      { code: `WEBHOOK_HTTP_${response.status}` }
    );
  }

  try {
    const data = (await response.json()) as { ok?: boolean; error?: string };
    if (data && data.ok === false) {
      throw Object.assign(new Error(data.error || 'Email webhook rejected request'), {
        code: 'WEBHOOK_REJECTED',
      });
    }
  } catch (err) {
    if (err instanceof Error && 'code' in err) {
      throw err;
    }
    // Non-JSON 2xx response is accepted
  }
}

const nodemailerEmailService: EmailServiceAdapter = {
  async sendPasswordResetOtp(payload: PasswordResetEmailPayload): Promise<void> {
    const { emailWebhookUrl, brevoApiKey, smtpFrom } = getEnvConfig();

    if (emailWebhookUrl) {
      await sendViaEmailWebhook(payload);
      return;
    }

    if (brevoApiKey) {
      await sendViaBrevoHttps(payload);
      return;
    }

    const transporter = createSmtpTransporter();

    await transporter.sendMail({
      from: smtpFrom,
      to: payload.to,
      subject: 'F1 Race Hub - Password Reset Verification Code',
      text: buildPasswordResetOtpEmailText(payload),
      html: buildPasswordResetOtpEmailHtml(payload),
    });
  },

  async verifyConfiguration(): Promise<boolean> {
    const { emailWebhookUrl, brevoApiKey, smtpFrom, smtpUser } = getEnvConfig();
    if (emailWebhookUrl) {
      return true;
    }
    if (brevoApiKey) {
      return Boolean(parseSenderAddress(smtpFrom, smtpUser).email);
    }

    const summary = getSmtpConfigSummary();
    if (!summary.configured) {
      return false;
    }

    try {
      const transporter = createSmtpTransporter();
      await transporter.verify();
      return true;
    } catch {
      return false;
    }
  },
};

let activeEmailService: EmailServiceAdapter = nodemailerEmailService;

export function setEmailServiceAdapter(adapter: EmailServiceAdapter): void {
  activeEmailService = adapter;
}

export function resetEmailServiceAdapter(): void {
  activeEmailService = nodemailerEmailService;
}

export async function sendPasswordResetOtpEmail(
  payload: PasswordResetEmailPayload
): Promise<void> {
  await activeEmailService.sendPasswordResetOtp(payload);
}

export async function verifySmtpConfiguration(): Promise<boolean> {
  return activeEmailService.verifyConfiguration();
}
