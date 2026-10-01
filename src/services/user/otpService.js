/**
 * Generates a random 6-digit numeric OTP.
 * @returns {string} 6-digit OTP string.
 */
export const generateOtp = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

/**
 * Generates an expiry timestamp in milliseconds for the OTP.
 * @param {number} minutes - Expiry duration in minutes.
 * @returns {number} Timestamp in milliseconds.
 */
export const generateOtpExpiry = (minutes = 2) => {
  return Date.now() + minutes * 60 * 1000;
};

/**
 * Validates the input OTP against the stored OTP and checks expiry.
 * @param {string} storedOtp - The OTP stored in session/db.
 * @param {string} inputOtp - The OTP entered by the user.
 * @param {number} expiry - The expiry timestamp in milliseconds.
 * @returns {object} { isValid: boolean, message: string }
 */
export const validateOtp = (storedOtp, inputOtp, expiry) => {
  if (!storedOtp) {
    return { isValid: false, message: 'OTP not found. Please request a new one.' };
  }
  if (!inputOtp || storedOtp.toString() !== inputOtp.toString()) {
    return { isValid: false, message: 'Invalid OTP.' };
  }
  if (expiry && Date.now() > expiry) {
    return { isValid: false, message: 'OTP has expired. Please request a new one.' };
  }
  return { isValid: true, message: 'OTP verified successfully.' };
};
