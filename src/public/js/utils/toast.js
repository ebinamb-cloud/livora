/**
 * Utility for showing beautiful Toast notifications
 */

// Inject the toast container into the DOM if it doesn't exist
const injectToastContainer = () => {
    if (!document.getElementById('livora-toast-container')) {
        const container = document.createElement('div');
        container.id = 'livora-toast-container';
        container.className = 'fixed bottom-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none';
        document.body.appendChild(container);
    }
    return document.getElementById('livora-toast-container');
};

/**
 * Show a toast notification
 * @param {string} message - The message to display
 * @param {string} type - 'success', 'error', 'info', 'warning'
 * @param {number} duration - Duration in ms (default 3000)
 */
const showToast = (message, type = 'info', duration = 3000) => {
    const container = injectToastContainer();
    
    const toast = document.createElement('div');
    
    // Base classes
    toast.className = 'pointer-events-auto transform transition-all duration-300 translate-y-full opacity-0 flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border max-w-sm w-full bg-white';
    
    let iconSvg = '';
    let iconColorClass = '';
    let borderColorClass = '';

    switch (type) {
        case 'success':
            iconColorClass = 'text-emerald-500 bg-emerald-100';
            borderColorClass = 'border-emerald-100';
            iconSvg = `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>`;
            break;
        case 'error':
            iconColorClass = 'text-rose-500 bg-rose-100';
            borderColorClass = 'border-rose-100';
            iconSvg = `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>`;
            break;
        case 'warning':
            iconColorClass = 'text-amber-500 bg-amber-100';
            borderColorClass = 'border-amber-100';
            iconSvg = `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>`;
            break;
        case 'info':
        default:
            iconColorClass = 'text-blue-500 bg-blue-100';
            borderColorClass = 'border-blue-100';
            iconSvg = `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>`;
            break;
    }

    toast.classList.add(borderColorClass);

    toast.innerHTML = `
        <div class="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${iconColorClass}">
            ${iconSvg}
        </div>
        <div class="flex-1 text-sm font-medium text-slate-800">
            ${message}
        </div>
        <button class="flex-shrink-0 text-slate-400 hover:text-slate-600 transition-colors focus:outline-none" onclick="this.parentElement.remove()">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
        </button>
    `;

    container.appendChild(toast);

    // Animate in
    requestAnimationFrame(() => {
        toast.classList.remove('translate-y-full', 'opacity-0');
    });

    // Auto remove
    setTimeout(() => {
        toast.classList.add('opacity-0', 'translate-x-full');
        setTimeout(() => toast.remove(), 300);
    }, duration);
};

window.showToast = showToast;
