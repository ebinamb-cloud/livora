document.addEventListener('DOMContentLoaded', () => {
  // --- PASSWORD VISIBILITY TOGGLE ---
  const toggleButtons = document.querySelectorAll('.password-toggle');
  toggleButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      if (input) {
        const isPassword = input.type === 'password';
        input.type = isPassword ? 'text' : 'password';
        
        // Toggle SVG Eye Icon between open and closed state
        if (isPassword) {
          btn.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-5 h-5 eye-icon">
              <path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.644C3.052 7.854 6.978 5.25 12 5.25c5.022 0 8.948 2.604 9.964 6.428a1.012 1.012 0 010 .644C20.948 16.146 17.022 18.75 12 18.75c-5.022 0-8.948-2.604-9.964-6.428z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          `;
        } else {
          btn.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-5 h-5 eye-icon">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
            </svg>
          `;
        }
      }
    });
  });

  // --- PASSWORD STRENGTH METER ---
  const passwordInput = document.getElementById('password');
  const strengthLabel = document.getElementById('password-strength-label');

  if (passwordInput && strengthLabel) {
    passwordInput.addEventListener('input', () => {
      const val = passwordInput.value;
      if (!val) {
        strengthLabel.textContent = 'None';
        strengthLabel.className = 'text-rose-500';
        return;
      }

      let criteriaCount = 0;
      if (/[A-Z]/.test(val)) criteriaCount++;
      if (/[a-z]/.test(val)) criteriaCount++;
      if (/[0-9]/.test(val)) criteriaCount++;
      if (/[^A-Za-z0-9]/.test(val)) criteriaCount++;

      if (val.length < 8) {
        strengthLabel.textContent = 'WEAK (Too Short)';
        strengthLabel.className = 'text-rose-500';
      } else if (criteriaCount < 3) {
        strengthLabel.textContent = 'WEAK';
        strengthLabel.className = 'text-rose-500';
      } else if (criteriaCount === 3) {
        strengthLabel.textContent = 'FAIR';
        strengthLabel.className = 'text-amber-500';
      } else {
        if (val.length >= 10) {
          strengthLabel.textContent = 'STRONG';
          strengthLabel.className = 'text-emerald-500';
        } else {
          strengthLabel.textContent = 'GOOD';
          strengthLabel.className = 'text-[#7C6AD8]';
        }
      }
    });
  }

  // --- HELPER VALIDATION FUNCTIONS ---
  const showError = (fieldId, message) => {
    const errorDiv = document.getElementById(`${fieldId}-error`);
    const input = document.getElementById(fieldId);
    if (errorDiv) {
      errorDiv.textContent = message;
      errorDiv.classList.remove('hidden');
    }
    if (input && fieldId !== 'terms') {
      input.classList.add('border-rose-400', 'ring-rose-400');
    }
  };

  const clearError = (fieldId) => {
    const errorDiv = document.getElementById(`${fieldId}-error`);
    const input = document.getElementById(fieldId);
    if (errorDiv) {
      errorDiv.textContent = '';
      errorDiv.classList.add('hidden');
    }
    if (input && fieldId !== 'terms') {
      input.classList.remove('border-rose-400', 'ring-rose-400');
    }
  };

  const validateName = (name) => {
    if (!name) return 'Full Name is required';
    if (name.length < 3) return 'Name must be at least 3 characters long';
    if (!/^[A-Za-z\s]+$/.test(name)) return 'Name can only contain alphabets and spaces';
    return null;
  };

  const validateEmail = (email) => {
    if (!email) return 'Email address is required';
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) return 'Please enter a valid email address';
    return null;
  };

  const validatePasswordStrength = (pwd) => {
    if (!pwd) return 'Password is required';
    if (pwd.length < 8) return 'Password must be at least 8 characters long';
    if (!/[A-Z]/.test(pwd)) return 'Password must contain at least one uppercase letter';
    if (!/[a-z]/.test(pwd)) return 'Password must contain at least one lowercase letter';
    if (!/[0-9]/.test(pwd)) return 'Password must contain at least one number';
    if (!/[^a-zA-Z0-9]/.test(pwd)) return 'Password must contain at least one special character';
    return null;
  };

  // --- SIGNUP FORM VALIDATION ---
  const signupForm = document.getElementById('signup-form');
  if (signupForm) {
    const fields = ['name', 'email', 'password', 'confirmPassword', 'terms'];
    
    // Inline keyup/change listeners
    fields.forEach(field => {
      const el = document.getElementById(field);
      if (el) {
        const eventName = field === 'terms' ? 'change' : 'input';
        el.addEventListener(eventName, () => {
          clearError(field);
          if (field === 'name') {
            const err = validateName(el.value.trim());
            if (err) showError(field, err);
          } else if (field === 'email') {
            const err = validateEmail(el.value.trim());
            if (err) showError(field, err);
          } else if (field === 'password') {
            const err = validatePasswordStrength(el.value);
            if (err) showError(field, err);
            
            // Re-validate confirmPassword if already typed
            const cp = document.getElementById('confirmPassword');
            if (cp && cp.value) {
              if (cp.value !== el.value) showError('confirmPassword', 'Confirm password must match the password');
              else clearError('confirmPassword');
            }
          } else if (field === 'confirmPassword') {
            const pwd = document.getElementById('password').value;
            if (el.value !== pwd) showError(field, 'Confirm password must match the password');
          } else if (field === 'terms') {
            if (!el.checked) showError(field, 'You must agree to the Terms of Service and Privacy Policy');
          }
        });
      }
    });

    signupForm.addEventListener('submit', (e) => {
      let isValid = true;
      fields.forEach(field => clearError(field));

      const nameVal = document.getElementById('name').value.trim();
      const emailVal = document.getElementById('email').value.trim();
      const pwdVal = document.getElementById('password').value;
      const cpVal = document.getElementById('confirmPassword').value;
      const termsChecked = document.getElementById('terms').checked;

      const nameErr = validateName(nameVal);
      if (nameErr) { showError('name', nameErr); isValid = false; }

      const emailErr = validateEmail(emailVal);
      if (emailErr) { showError('email', emailErr); isValid = false; }

      const pwdErr = validatePasswordStrength(pwdVal);
      if (pwdErr) { showError('password', pwdErr); isValid = false; }

      if (cpVal !== pwdVal) {
        showError('confirmPassword', 'Confirm password must match the password');
        isValid = false;
      }

      if (!termsChecked) {
        showError('terms', 'You must agree to the Terms of Service and Privacy Policy');
        isValid = false;
      }

      if (!isValid) {
        e.preventDefault();
      }
    });
  }

  // --- LOGIN FORM VALIDATION ---
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', (e) => {
      let isValid = true;
      clearError('email');
      clearError('password');

      const emailVal = document.getElementById('email').value.trim();
      const pwdVal = document.getElementById('password').value;

      const emailErr = validateEmail(emailVal);
      if (emailErr) { showError('email', emailErr); isValid = false; }

      if (!pwdVal) {
        showError('password', 'Password is required');
        isValid = false;
      }

      if (!isValid) {
        e.preventDefault();
      }
    });
  }

  // --- FORGOT PASSWORD VALIDATION ---
  const forgotForm = document.getElementById('forgot-form');
  if (forgotForm) {
    forgotForm.addEventListener('submit', (e) => {
      let isValid = true;
      clearError('email');

      const emailVal = document.getElementById('email').value.trim();
      const emailErr = validateEmail(emailVal);
      if (emailErr) { showError('email', emailErr); isValid = false; }

      if (!isValid) {
        e.preventDefault();
      }
    });
  }

  // --- RESET PASSWORD VALIDATION ---
  const resetForm = document.getElementById('reset-form');
  if (resetForm) {
    resetForm.addEventListener('submit', (e) => {
      let isValid = true;
      clearError('password');
      clearError('confirmPassword');

      const pwdVal = document.getElementById('password').value;
      const cpVal = document.getElementById('confirmPassword').value;

      const pwdErr = validatePasswordStrength(pwdVal);
      if (pwdErr) { showError('password', pwdErr); isValid = false; }

      if (cpVal !== pwdVal) {
        showError('confirmPassword', 'Confirm password must match the password');
        isValid = false;
      }

      if (!isValid) {
        e.preventDefault();
      }
    });
  }

  // --- OTP SCREEN LOGIC ---
  const otpForm = document.getElementById('otp-form');
  if (otpForm) {
    const boxes = document.querySelectorAll('.otp-box');
    const otpError = document.getElementById('otp-error');
    const resendBtn = document.getElementById('resend-otp-btn');
    const timerDisplay = document.getElementById('countdown-timer');
    const successOverlay = document.getElementById('otp-success-overlay');

    // Autofocus and input progression
    boxes.forEach((box, idx) => {
      // Focus on first box on start
      if (idx === 0) box.focus();

      box.addEventListener('input', (e) => {
        const val = box.value;
        // Make sure it is numeric
        if (/[^0-9]/.test(val)) {
          box.value = '';
          return;
        }
        
        // Auto-navigate to next input
        if (val.length === 1 && idx < boxes.length - 1) {
          boxes[idx + 1].focus();
        }
      });

      box.addEventListener('keydown', (e) => {
        // Backspace navigate to previous input
        if (e.key === 'Backspace' && !box.value && idx > 0) {
          boxes[idx - 1].focus();
        }
      });
    });

    // Countdown Timer (2 minutes)
    let timeLeft = 2 * 60; // 120 seconds
    let timerInterval;

    const startTimer = () => {
      timeLeft = 2 * 60;
      resendBtn.disabled = true;
      resendBtn.classList.remove('text-[#7C6AD8]', 'hover:text-[#6853C3]', 'cursor-pointer');
      resendBtn.classList.add('text-slate-300', 'cursor-not-allowed');

      clearInterval(timerInterval);
      timerInterval = setInterval(() => {
        timeLeft--;
        const min = String(Math.floor(timeLeft / 60)).padStart(2, '0');
        const sec = String(timeLeft % 60).padStart(2, '0');
        timerDisplay.textContent = `${min}:${sec}`;

        if (timeLeft <= 0) {
          clearInterval(timerInterval);
          resendBtn.disabled = false;
          resendBtn.classList.remove('text-slate-300', 'cursor-not-allowed');
          resendBtn.classList.add('text-[#7C6AD8]', 'hover:text-[#6853C3]', 'cursor-pointer');
        }
      }, 1000);
    };

    startTimer();

    // Resend OTP Action
    resendBtn.addEventListener('click', async () => {
      if (resendBtn.disabled) return;
      try {
        otpError.classList.add('hidden');
        const response = await fetch('/resend-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        });
        const result = await response.json();
        
        if (result.success) {
          alert('OTP resent successfully.');
          startTimer();
          boxes[0].focus();
        } else {
          otpError.textContent = result.message || 'Error resending OTP.';
          otpError.classList.remove('hidden');
        }
      } catch (err) {
        otpError.textContent = 'Network error. Please try again.';
        otpError.classList.remove('hidden');
      }
    });

    // Form submission via fetch (for playing success animation)
    otpForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      otpError.classList.add('hidden');

      // Assemble OTP digits
      let otpCode = '';
      boxes.forEach(box => { otpCode += box.value; });

      if (otpCode.length !== 6 || /[^0-9]/.test(otpCode)) {
        otpError.textContent = 'Please enter a valid 6-digit OTP code.';
        otpError.classList.remove('hidden');
        return;
      }

      try {
        const response = await fetch('/verify-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ otp: otpCode })
        });
        const result = await response.json();

        if (result.success) {
          // Play success animation
          successOverlay.classList.remove('pointer-events-none', 'opacity-0');
          successOverlay.classList.add('opacity-100');
          
          setTimeout(() => {
            window.location.href = result.redirectUrl || '/success';
          }, 1800);
        } else {
          otpError.textContent = result.message || 'Verification failed.';
          otpError.classList.remove('hidden');
        }
      } catch (err) {
        otpError.textContent = 'Network error. Please try again.';
        otpError.classList.remove('hidden');
      }
    });
  }
});
