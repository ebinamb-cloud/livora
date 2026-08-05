document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('otp-form');
  if (!form) return;

  const boxes = document.querySelectorAll('.otp-box');
  const errorDiv = document.getElementById('otp-error');
  const resendBtn = document.getElementById('resend-otp-btn');
  const timerDisplay = document.getElementById('countdown-timer');
  const verifyBtn = document.getElementById('verify-submit-btn');
  const overlay = document.getElementById('otp-success-overlay');
  
  const verifyUrl = form.getAttribute('data-verify-url') || '/verify-otp';
  const resendUrl = form.getAttribute('data-resend-url') || '/resend-otp';

  // Autofocus first box
  if (boxes.length > 0) boxes[0].focus();

  // Setup input behavior
  boxes.forEach((box, index) => {
    box.addEventListener('input', (e) => {
      // Allow only numbers
      if (/[^0-9]/.test(e.target.value)) {
        e.target.value = '';
        return;
      }
      if (e.target.value.length === 1 && index < boxes.length - 1) {
        boxes[index + 1].focus();
      }
    });

    box.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && e.target.value.length === 0 && index > 0) {
        boxes[index - 1].focus();
      }
    });

    box.addEventListener('paste', (e) => {
      e.preventDefault();
      const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
      if (pastedData) {
        for (let i = 0; i < pastedData.length; i++) {
          if (boxes[i]) boxes[i].value = pastedData[i];
        }
        if (pastedData.length < 6) {
          boxes[pastedData.length].focus();
        } else {
          boxes[5].focus();
        }
      }
    });
  });

  // Timer logic
  let countdown = null;

  function getExpiryTime() {
    const raw = form.getAttribute('data-expiry');
    if (!raw) return 0;
    const num = Number(raw);
    if (!isNaN(num) && num > 0) return num;
    const dateNum = new Date(raw).getTime();
    return isNaN(dateNum) ? 0 : dateNum;
  }

  function startTimer() {
    if (countdown) {
      clearInterval(countdown);
      countdown = null;
    }

    const endTime = getExpiryTime();
    updateDisplay(endTime);

    const now = Date.now();
    if (endTime > now) {
      countdown = setInterval(() => {
        updateDisplay(endTime);
      }, 1000);
    }
  }

  function updateDisplay(endTime) {
    const now = Date.now();
    const timeLeft = Math.max(0, Math.floor((endTime - now) / 1000));
    
    if (timeLeft <= 0) {
      if (countdown) {
        clearInterval(countdown);
        countdown = null;
      }
      if (timerDisplay) timerDisplay.textContent = '00:00';
      if (resendBtn) {
        resendBtn.disabled = false;
        resendBtn.classList.remove('text-slate-300', 'cursor-not-allowed');
        resendBtn.classList.add('text-[#7C6AD8]', 'hover:text-[#6853C3]', 'cursor-pointer');
        resendBtn.textContent = 'Resend OTP';
      }
    } else {
      const m = Math.floor(timeLeft / 60).toString().padStart(2, '0');
      const s = (timeLeft % 60).toString().padStart(2, '0');
      if (timerDisplay) timerDisplay.textContent = `${m}:${s}`;
      
      if (resendBtn) {
        resendBtn.disabled = true;
        resendBtn.classList.add('text-slate-300', 'cursor-not-allowed');
        resendBtn.classList.remove('text-[#7C6AD8]', 'hover:text-[#6853C3]', 'cursor-pointer');
        resendBtn.textContent = 'Resend OTP';
      }
    }
  }

  startTimer();

  // Permanently disables the resend button when the server-side limit is reached
  function setResendLimitReached() {
    if (!resendBtn) return;
    resendBtn.disabled = true;
    resendBtn.classList.add('text-slate-300', 'cursor-not-allowed');
    resendBtn.classList.remove('text-[#7C6AD8]', 'hover:text-[#6853C3]', 'cursor-pointer');
    resendBtn.textContent = 'Max resend limit reached';
  }

  // Resend logic
  if (resendBtn) {
    resendBtn.addEventListener('click', async () => {
      if (resendBtn.disabled) return;

      try {
        resendBtn.disabled = true;
        resendBtn.classList.add('text-slate-300', 'cursor-not-allowed');
        resendBtn.classList.remove('text-[#7C6AD8]', 'hover:text-[#6853C3]', 'cursor-pointer');
        resendBtn.textContent = 'Sending...';

        const res = await fetch(resendUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        });
        
        const data = await res.json();
        if (data.success) {
          if (data.otpExpiry) {
            form.setAttribute('data-expiry', data.otpExpiry.toString());
          }
          startTimer();
          if (errorDiv) {
            errorDiv.textContent = 'New OTP sent successfully.';
            errorDiv.className = 'text-xs font-medium text-center text-emerald-500 mt-2';
            errorDiv.classList.remove('hidden');
          }
        } else {
          if (data.resendLimitReached) {
            // Permanent — do not re-enable the button
            setResendLimitReached();
          } else {
            // Transient error — let user retry
            resendBtn.disabled = false;
            resendBtn.classList.remove('text-slate-300', 'cursor-not-allowed');
            resendBtn.classList.add('text-[#7C6AD8]', 'hover:text-[#6853C3]', 'cursor-pointer');
            resendBtn.textContent = 'Resend OTP';
          }
          if (errorDiv) {
            errorDiv.textContent = data.message || 'Error requesting new OTP.';
            errorDiv.className = 'text-xs text-rose-500 font-medium text-center mt-2';
            errorDiv.classList.remove('hidden');
          }
        }
      } catch (err) {
        if (errorDiv) {
          errorDiv.textContent = 'Network error requesting new OTP.';
          errorDiv.className = 'text-xs text-rose-500 font-medium text-center mt-2';
          errorDiv.classList.remove('hidden');
        }
        resendBtn.disabled = false;
        resendBtn.classList.remove('text-slate-300', 'cursor-not-allowed');
        resendBtn.classList.add('text-[#7C6AD8]', 'hover:text-[#6853C3]', 'cursor-pointer');
        resendBtn.textContent = 'Resend OTP';
      }
    });
  }

  // Form submission
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (errorDiv) {
      errorDiv.classList.add('hidden');
      errorDiv.className = 'text-xs text-rose-500 font-medium text-center hidden';
    }
    
    const otpCode = Array.from(boxes).map(i => i.value).join('');
    
    if (otpCode.length < 6) {
      if (errorDiv) {
        errorDiv.textContent = 'Please enter the complete 6-digit OTP.';
        errorDiv.classList.remove('hidden');
      }
      return;
    }

    if (verifyBtn) {
      verifyBtn.disabled = true;
      verifyBtn.innerHTML = `<svg class="animate-spin h-5 w-5 mx-auto text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>`;
    }

    try {
      const res = await fetch(verifyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp: otpCode })
      });
      
      const data = await res.json();
      
      if (data.success) {
        if (overlay) overlay.classList.remove('opacity-0', 'pointer-events-none');
        
        setTimeout(() => {
          window.location.href = data.redirectUrl || '/';
        }, 1500);
      } else {
        if (errorDiv) {
          errorDiv.textContent = data.message || 'Invalid OTP.';
          errorDiv.classList.remove('hidden');
        }
        if (verifyBtn) {
          verifyBtn.disabled = false;
          verifyBtn.innerHTML = 'VERIFY CODE';
        }
        boxes[5].focus();
      }
    } catch (error) {
      if (errorDiv) {
        errorDiv.textContent = 'An error occurred. Please try again.';
        errorDiv.classList.remove('hidden');
      }
      if (verifyBtn) {
        verifyBtn.disabled = false;
        verifyBtn.innerHTML = 'VERIFY CODE';
      }
    }
  });
});
