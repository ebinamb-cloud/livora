const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.EMAIL_PORT || '587'),
  secure: process.env.EMAIL_SECURE === 'true', 
  auth: {
    user: process.env.EMAIL_USER, 
    pass: process.env.EMAIL_PASS  
  }
});

/**
 * Sends a premium-designed OTP verification email to the user.
 * Falls back to logging the OTP to the console if SMTP is unconfigured.
 * 
 * @param {string} toEmail - Recipient email.
 * @param {string} otp - 6-digit OTP code.
 */
exports.sendOtpEmail = async (toEmail, otp) => {
  const mailOptions = {
    from: `"Livora Atelier" <${process.env.EMAIL_FROM || process.env.EMAIL_USER || 'no-reply@livora.com'}>`,
    to: toEmail,
    subject: 'Verify Your Livora Account',
    html: `
      <div style="background-color: #F6F3FF; padding: 40px 10px; font-family: 'Outfit', sans-serif; text-align: center; color: #1e293b;">
        <div style="max-w: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 24px; padding: 40px; border: 1px solid rgba(124, 106, 216, 0.1); box-shadow: 0 10px 15px -3px rgba(124, 106, 216, 0.05);">
          <!-- Logo -->
          <div style="margin-bottom: 24px;">
            <h1 style="font-family: 'Playfair Display', serif; font-size: 32px; font-weight: normal; color: #0f172a; margin: 0; letter-spacing: 2px;">LIVORA</h1>
            <p style="font-size: 11px; text-transform: uppercase; letter-spacing: 3px; color: #7c6ad8; margin: 4px 0 0 0;">Bridal Atelier</p>
          </div>
          
          <hr style="border: 0; border-top: 1px solid #F6F3FF; margin-bottom: 32px;">
          
          <!-- Content -->
          <h2 style="font-family: 'Playfair Display', serif; font-size: 24px; font-weight: normal; color: #0f172a; margin-bottom: 12px;">Confirm Your Email</h2>
          <p style="font-size: 14px; color: #64748b; line-height: 1.6; max-width: 400px; margin: 0 auto 32px auto;">
            Thank you for creating an account with Livora. Please use the verification code below to complete your registration.
          </p>
          
          <!-- OTP Box -->
          <div style="background-color: #F6F3FF; border-radius: 16px; padding: 20px 40px; display: inline-block; margin-bottom: 32px; border: 1px dashed rgba(124, 106, 216, 0.2);">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #7c6ad8;">${otp}</span>
          </div>
          
          <p style="font-size: 12px; color: #94a3b8; margin-bottom: 32px;">
            This OTP is valid for <strong style="color: #7c6ad8;">2 minutes</strong>. If you did not request this code, please ignore this email.
          </p>
          
          <hr style="border: 0; border-top: 1px solid #F6F3FF; margin-bottom: 24px;">
          
          <!-- Footer -->
          <p style="font-size: 11px; color: #94a3b8; line-height: 1.4; margin: 0;">
            &copy; 2026 Livora Atelier. All rights reserved.<br>
            If you have any questions, please contact our client care at support@livora.com.
          </p>
        </div>
      </div>
    `
  };

  try {
    console.log(`[Signup Flow] Recipient email: ${toEmail}`);
    console.log(`[Signup Flow] Generated OTP: ${otp}`);

    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      console.log('==================================================');
      console.log(`[DEVELOPMENT MODE] Nodemailer email credentials not set.`);
      console.log(`To Verify: Use the code below on the OTP Page.`);
      console.log(`Target Email: ${toEmail}`);
      console.log(`Verification OTP Code: ${otp}`);
      console.log('==================================================');
      return true;
    }

    console.log(`[Signup Flow] Verifying SMTP transporter configuration...`);
    try {
      await transporter.verify();
      console.log(`[Signup Flow] Transporter verification successful.`);
    } catch (verifyError) {
      console.error(`[Signup Flow] Transporter verification failed. Stack trace:`, verifyError.stack || verifyError);
      throw new Error(`SMTP Transporter verification failed: ${verifyError.message}`);
    }

    console.log(`[Signup Flow] Sending OTP...`);
    const info = await transporter.sendMail(mailOptions);
    console.log(`[Signup Flow] Email sent successfully.`);
    console.log(`[Signup Flow] Complete Nodemailer response:`, info);
    return true;
  } catch (err) {
    console.error(`[Signup Flow] Nodemailer error sending email to ${toEmail}:`, err.stack || err);
    throw err;
  }
};

/**
 * Sends a password reset OTP email to the authenticated user's registered email.
 * Falls back to logging the OTP to the console if SMTP is unconfigured.
 *
 * @param {string} toEmail - Recipient email (user's registered email).
 * @param {string} otp - 6-digit OTP code.
 */
exports.sendResetPasswordOtpEmail = async (toEmail, otp) => {
  const mailOptions = {
    from: `"Livora Atelier" <${process.env.EMAIL_FROM || process.env.EMAIL_USER || 'no-reply@livora.com'}>`,
    to: toEmail,
    subject: 'Reset Your Livora Password',
    html: `
      <div style="background-color: #F6F3FF; padding: 40px 10px; font-family: 'Outfit', sans-serif; text-align: center; color: #1e293b;">
        <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 24px; padding: 40px; border: 1px solid rgba(124, 106, 216, 0.1); box-shadow: 0 10px 15px -3px rgba(124, 106, 216, 0.05);">
          <!-- Logo -->
          <div style="margin-bottom: 24px;">
            <h1 style="font-family: 'Playfair Display', serif; font-size: 32px; font-weight: normal; color: #0f172a; margin: 0; letter-spacing: 2px;">LIVORA</h1>
            <p style="font-size: 11px; text-transform: uppercase; letter-spacing: 3px; color: #7c6ad8; margin: 4px 0 0 0;">Bridal Atelier</p>
          </div>

          <hr style="border: 0; border-top: 1px solid #F6F3FF; margin-bottom: 32px;">

          <!-- Content -->
          <h2 style="font-family: 'Playfair Display', serif; font-size: 24px; font-weight: normal; color: #0f172a; margin-bottom: 12px;">Password Reset Request</h2>
          <p style="font-size: 14px; color: #64748b; line-height: 1.6; max-width: 400px; margin: 0 auto 32px auto;">
            We received a request to reset your Livora account password. Use the verification code below to proceed. If you did not request this, you can safely ignore this email.
          </p>

          <!-- OTP Box -->
          <div style="background-color: #F6F3FF; border-radius: 16px; padding: 20px 40px; display: inline-block; margin-bottom: 32px; border: 1px dashed rgba(124, 106, 216, 0.2);">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #7c6ad8;">${otp}</span>
          </div>

          <p style="font-size: 12px; color: #94a3b8; margin-bottom: 32px;">
            This OTP is valid for <strong style="color: #7c6ad8;">2 minutes</strong>. Do not share this code with anyone.
          </p>

          <hr style="border: 0; border-top: 1px solid #F6F3FF; margin-bottom: 24px;">

          <!-- Footer -->
          <p style="font-size: 11px; color: #94a3b8; line-height: 1.4; margin: 0;">
            &copy; 2026 Livora Atelier. All rights reserved.<br>
            If you have any questions, please contact our client care at support@livora.com.
          </p>
        </div>
      </div>
    `
  };

  try {
    console.log(`[Reset Password Flow] Recipient email: ${toEmail}`);
    console.log(`[Reset Password Flow] Generated OTP: ${otp}`);

    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      console.log('==================================================');
      console.log(`[DEVELOPMENT MODE] Nodemailer email credentials not set.`);
      console.log(`Reset Password OTP for: ${toEmail}`);
      console.log(`OTP Code: ${otp}`);
      console.log('==================================================');
      return true;
    }

    await transporter.verify();
    const info = await transporter.sendMail(mailOptions);
    console.log(`[Reset Password Flow] Email sent successfully.`, info);
    return true;
  } catch (err) {
    console.error(`[Reset Password Flow] Nodemailer error sending email to ${toEmail}:`, err.stack || err);
    throw err;
  }
};

/**
 * Sends an email change OTP email to the user.
 *
 * @param {string} toEmail - Recipient email.
 * @param {string} otp - 6-digit OTP code.
 */
exports.sendEmailChangeOtp = async (toEmail, otp) => {
  const mailOptions = {
    from: `"Livora Atelier" <${process.env.EMAIL_FROM || process.env.EMAIL_USER || 'no-reply@livora.com'}>`,
    to: toEmail,
    subject: 'Livora - Email Change Request',
    html: `
      <div style="background-color: #F6F3FF; padding: 40px 10px; font-family: 'Outfit', sans-serif; text-align: center; color: #1e293b;">
        <div style="max-w: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 24px; padding: 40px; border: 1px solid rgba(124, 106, 216, 0.1); box-shadow: 0 10px 15px -3px rgba(124, 106, 216, 0.05);">
          <!-- Logo -->
          <div style="margin-bottom: 24px;">
            <h1 style="font-family: 'Playfair Display', serif; font-size: 32px; font-weight: normal; color: #0f172a; margin: 0; letter-spacing: 2px;">LIVORA</h1>
            <p style="font-size: 11px; text-transform: uppercase; letter-spacing: 3px; color: #7c6ad8; margin: 4px 0 0 0;">Bridal Atelier</p>
          </div>
          
          <hr style="border: 0; border-top: 1px solid #F6F3FF; margin-bottom: 32px;">
          
          <!-- Content -->
          <h2 style="font-family: 'Playfair Display', serif; font-size: 24px; font-weight: normal; color: #0f172a; margin-bottom: 12px;">Email Change Verification</h2>
          <p style="font-size: 14px; color: #64748b; line-height: 1.6; max-width: 400px; margin: 0 auto 32px auto;">
            We received a request to change the email address associated with your Livora account. Please use the verification code below to authorize this change.
          </p>
          
          <!-- OTP Box -->
          <div style="background-color: #F6F3FF; border-radius: 16px; padding: 20px 40px; display: inline-block; margin-bottom: 32px; border: 1px dashed rgba(124, 106, 216, 0.2);">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #7c6ad8;">${otp}</span>
          </div>
          
          <p style="font-size: 12px; color: #94a3b8; margin-bottom: 32px;">
            This OTP is valid for <strong style="color: #7c6ad8;">2 minutes</strong>. If you did not request this, please secure your account immediately.
          </p>
          
          <hr style="border: 0; border-top: 1px solid #F6F3FF; margin-bottom: 24px;">
          
          <!-- Footer -->
          <p style="font-size: 11px; color: #94a3b8; line-height: 1.4; margin: 0;">
            &copy; 2026 Livora Atelier. All rights reserved.<br>
            If you have any questions, please contact our client care at support@livora.com.
          </p>
        </div>
      </div>
    `
  };

  try {
    console.log(`[Email Change Flow] Recipient email: ${toEmail}`);
    console.log(`[Email Change Flow] Generated OTP: ${otp}`);

    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      console.log('==================================================');
      console.log(`[DEVELOPMENT MODE] Nodemailer email credentials not set.`);
      console.log(`Email Change OTP for: ${toEmail}`);
      console.log(`OTP Code: ${otp}`);
      console.log('==================================================');
      return true;
    }

    await transporter.verify();
    const info = await transporter.sendMail(mailOptions);
    console.log(`[Email Change Flow] Email sent successfully.`, info);
    return true;
  } catch (err) {
    console.error(`[Email Change Flow] Nodemailer error sending email to ${toEmail}:`, err.stack || err);
    throw err;
  }
};
