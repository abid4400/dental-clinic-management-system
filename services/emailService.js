const nodemailer = require('nodemailer');

/**
 * Outbound email (appointment reminders, password resets, verification,
 * follow-ups). If SMTP is not configured in .env the service degrades
 * gracefully: emails are logged to the console instead of thrown away,
 * so every flow remains testable in development.
 */
let transporter = null;

function isConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER);
}

function getTransporter() {
  if (!transporter && isConfigured()) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

/** Minimal branded HTML wrapper shared by all outbound emails. */
function wrapHtml({ title, bodyHtml, clinicName = 'Dental Clinic' }) {
  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f1f5f9;padding:24px">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
      <div style="background:#0d9488;color:#ffffff;padding:20px 24px;font-size:18px;font-weight:600">${clinicName}</div>
      <div style="padding:24px;color:#1e293b;font-size:15px;line-height:1.6">
        <h2 style="margin:0 0 12px;font-size:17px">${title}</h2>
        ${bodyHtml}
      </div>
      <div style="padding:16px 24px;color:#94a3b8;font-size:12px;border-top:1px solid #e2e8f0">
        This is an automated message from ${clinicName}. Please do not reply.
      </div>
    </div>
  </div>`;
}

/**
 * Send an email. Returns { sent: boolean }.
 * @param {{to: string, subject: string, title?: string, html?: string, text?: string, clinicName?: string}} opts
 */
async function sendMail({ to, subject, title, html, text, clinicName }) {
  if (!to) return { sent: false, reason: 'no recipient' };

  const message = {
    from: process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@clinic.local',
    to,
    subject,
    text: text || '',
    html: wrapHtml({ title: title || subject, bodyHtml: html || `<p>${text || ''}</p>`, clinicName }),
  };

  const t = getTransporter();
  if (!t) {
    console.log(`[email:dev] To: ${to} | Subject: ${subject} | ${text || '(html body)'}`);
    return { sent: false, reason: 'smtp not configured' };
  }

  try {
    await t.sendMail(message);
    return { sent: true };
  } catch (err) {
    console.error('[email] send failed:', err.message);
    return { sent: false, reason: err.message };
  }
}

module.exports = { sendMail, isConfigured };
