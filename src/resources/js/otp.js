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
  const storageKey = form.getAttribute('data-storage-key') || 'otpEndTime';
  const resendCountKey = storageKey + 'ResendCount';
  
  const DURATION = 120; // 2 minutes
  const MAX_RESEND = 3;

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
  let countdown;

  function startTimer() {
    clearInterval(countdown);
    let endTime = localStorage.getItem(storageKey);
    if (!endTime || Date.now() > parseInt(endTime, 10)) {
      endTime = Date.now() + DURATION * 1000;
      localStorage.setItem(storageKey, endTime.toString());
    }

    updateDisplay(endTime);
    countdown = setInterval(() => {
      updateDisplay(endTime);
    }, 1000);
  }

  function updateDisplay(endTime) {
    const now = Date.now();
    const timeLeft = Math.max(0, Math.floor((endTime - now) / 1000));
    
    if (timeLeft <= 0) {
      clearInterval(countdown);
      if (timerDisplay) timerDisplay.textContent = '00:00';
      
      let resendCount = parseInt(localStorage.getItem(resendCountKey) || '0');
      if (resendCount < MAX_RESEND) {
        if (resendBtn) {
          resendBtn.disabled = false;
          resendBtn.classList.remove('text-slate-300', 'cursor-not-allowed');
          resendBtn.classList.add('text-[#7C6AD8]', 'hover:text-[#6853C3]', 'cursor-pointer');
          resendBtn.textContent = 'Resend OTP';
        }
      } else {
        if (resendBtn) {
          resendBtn.disabled = true;
          resendBtn.textContent = 'Max resend limit reached';
        }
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

  // Resend logic
  if (resendBtn) {
    resendBtn.addEventListener('click', async () => {
      if (resendBtn.disabled) return;
      
      let resendCount = parseInt(localStorage.getItem(resendCountKey) || '0');
      if (resendCount >= MAX_RESEND) return;

      try {
        resendBtn.disabled = true;
        resendBtn.textContent = 'Sending...';

        const res = await fetch(resendUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        });
        
        const data = await res.json();
        if (data.success) {
          resendCount++;
          localStorage.setItem(resendCountKey, resendCount.toString());
          localStorage.setItem(storageKey, (Date.now() + DURATION * 1000).toString());
          startTimer();
          if (errorDiv) {
            errorDiv.textContent = 'New OTP sent successfully.';
            errorDiv.className = 'text-xs font-medium text-center text-emerald-500 mt-2';
            errorDiv.classList.remove('hidden');
          }
        } else {
          if (errorDiv) {
            errorDiv.textContent = data.message || 'Error requesting new OTP.';
            errorDiv.className = 'text-xs text-rose-500 font-medium text-center mt-2';
            errorDiv.classList.remove('hidden');
          }
          resendBtn.disabled = false;
          resendBtn.textContent = 'Resend OTP';
        }
      } catch (err) {
        if (errorDiv) {
          errorDiv.textContent = 'Network error requesting new OTP.';
          errorDiv.className = 'text-xs text-rose-500 font-medium text-center mt-2';
          errorDiv.classList.remove('hidden');
        }
        resendBtn.disabled = false;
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
        localStorage.removeItem(storageKey);
        localStorage.removeItem(resendCountKey);
        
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
        boxes.forEach(i => i.value = '');
        boxes[0].focus();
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
