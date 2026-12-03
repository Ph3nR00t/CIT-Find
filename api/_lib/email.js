require('./env');

function buildOtpHtml({ fullname, otp, purpose }) {
  const actionText = purpose === 'login' ? 'sign in to your account' : 'verify your email address';
  return `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #eee; border-radius: 10px;">
      <h2 style="color: #800000; margin-top: 0;">CIT-FIND Verification Code</h2>
      <p>Hi ${fullname || 'there'},</p>
      <p>Use the 6-digit OTP below to ${actionText}:</p>
      <div style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #800000; background: #fff8e6; padding: 14px 20px; text-align: center; border-radius: 8px; margin: 20px 0;">
        ${otp}
      </div>
      <p style="color: #666; font-size: 13px;">This code expires in 10 minutes. If you did not request this, you can safely ignore this email.</p>
    </div>
  `;
}

async function sendOtpEmail({ to, fullname, otp, purpose }) {
  const fromEmail = process.env.EMAIL_FROM || 'no-reply@cit-find.local';
  const fromName = process.env.EMAIL_FROM_NAME || 'CIT-FIND';
  const subject = purpose === 'login' ? 'Your CIT-FIND Login OTP' : 'Verify Your CIT-FIND Account';
  const html = buildOtpHtml({ fullname, otp, purpose });

  if (process.env.BREVO_API_KEY) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': process.env.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email: to, name: fullname || to }],
        subject,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Brevo email error (${res.status}): ${errText}`);
    }
    return { delivered: true, provider: 'brevo' };
  }

  if (process.env.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: `${fromName} <${fromEmail}>`,
        to: [to],
        subject,
        html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Resend email error (${res.status}): ${errText}`);
    }
    return { delivered: true, provider: 'resend' };
  }

  if (process.env.VERCEL !== '1') {
    console.log(`[DEV OTP] (${purpose}) ${to} -> ${otp}`);
    return { delivered: false, devMode: true };
  }

  throw new Error('Email OTP service is not configured. Set BREVO_API_KEY or RESEND_API_KEY in Vercel.');
}

module.exports = { sendOtpEmail };
