// Global togglePassword function available immediately for inline onclick handlers
window.togglePassword = function (inputId, button) {
  const input = typeof inputId === 'string' ? document.getElementById(inputId) : inputId;
  if (!input) return;
  const isPassword = input.type === 'password';
  input.type = isPassword ? 'text' : 'password';

  const btn = button || (typeof event !== 'undefined' && event ? event.currentTarget : null);
  if (btn) {
    const svg = btn.querySelector('svg') || (btn.tagName && btn.tagName.toLowerCase() === 'svg' ? btn : null);
    if (svg) {
      if (isPassword) {
        // Change to Open eye SVG path
        svg.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" /><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />';
      } else {
        // Change to Closed eye SVG path
        svg.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />';
      }
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  // --- DISABLE PASTING IN PASSWORD FIELDS ---
  const showPasswordToast = (inputEl) => {
    const existing = document.getElementById('password-paste-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'password-paste-toast';
    toast.textContent = 'Pasting is not allowed in password fields.';
    toast.className =
      'fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-rose-500 text-white text-xs font-semibold px-4 py-2 rounded-xl shadow-lg shadow-rose-500/30 transition-opacity duration-300 pointer-events-none opacity-0';
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.remove('opacity-0');
    });

    setTimeout(() => {
      toast.classList.add('opacity-0');
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  };

  document.addEventListener('paste', (e) => {
    if (
      e.target &&
      e.target.tagName === 'INPUT' &&
      (e.target.type === 'password' || e.target.id.toLowerCase().includes('password'))
    ) {
      e.preventDefault();
      showPasswordToast(e.target);
    }
  });

  document.addEventListener('drop', (e) => {
    if (
      e.target &&
      e.target.tagName === 'INPUT' &&
      (e.target.type === 'password' || e.target.id.toLowerCase().includes('password'))
    ) {
      e.preventDefault();
      showPasswordToast(e.target);
    }
  });

  // --- PASSWORD VISIBILITY TOGGLE VIA EVENT DELEGATION ---
  document.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.password-toggle') : null;
    if (btn) {
      e.preventDefault();
      const targetId = btn.getAttribute('data-target');
      window.togglePassword(targetId, btn);
    }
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
});
