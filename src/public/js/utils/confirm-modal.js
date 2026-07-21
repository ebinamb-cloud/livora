/**
 * Utility for showing beautiful Confirm Modals
 */

// Inject the modal container into the DOM if it doesn't exist
const injectConfirmModalContainer = () => {
    if (!document.getElementById('livora-confirm-modal-container')) {
        const container = document.createElement('div');
        container.id = 'livora-confirm-modal-container';
        container.className = 'fixed inset-0 z-[9999] flex items-center justify-center hidden';
        container.innerHTML = `
            <!-- Backdrop -->
            <div id="livora-confirm-backdrop" class="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity opacity-0"></div>
            
            <!-- Modal Content -->
            <div id="livora-confirm-content" class="relative bg-white rounded-2xl shadow-xl w-full max-w-sm mx-4 overflow-hidden transform transition-all scale-95 opacity-0">
                <div class="p-6 text-center">
                    <!-- Icon -->
                    <div id="livora-confirm-icon" class="mx-auto w-12 h-12 rounded-full flex items-center justify-center mb-4">
                    </div>
                    
                    <h3 id="livora-confirm-title" class="text-lg font-bold text-slate-900 mb-2 font-outfit"></h3>
                    <p id="livora-confirm-message" class="text-sm text-slate-500 mb-6"></p>
                    
                    <div class="flex gap-3">
                        <button id="livora-confirm-cancel" class="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition-colors focus:outline-none">
                            Cancel
                        </button>
                        <button id="livora-confirm-confirm" class="flex-1 px-4 py-2 text-white text-sm font-semibold rounded-xl transition-colors focus:outline-none">
                            Confirm
                        </button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(container);
    }
    return document.getElementById('livora-confirm-modal-container');
};

/**
 * Show a confirmation modal
 * @param {Object} options
 * @param {string} options.title - The modal title
 * @param {string} options.message - The modal message
 * @param {string} options.confirmText - Text for the confirm button (default: 'Confirm')
 * @param {string} options.cancelText - Text for the cancel button (default: 'Cancel')
 * @param {string} options.type - 'danger', 'warning', 'info' (default: 'info')
 * @returns {Promise<boolean>} - Resolves to true if confirmed, false if cancelled
 */
const showConfirmModal = (options) => {
    return new Promise((resolve) => {
        const container = injectConfirmModalContainer();
        const backdrop = document.getElementById('livora-confirm-backdrop');
        const content = document.getElementById('livora-confirm-content');
        const titleEl = document.getElementById('livora-confirm-title');
        const messageEl = document.getElementById('livora-confirm-message');
        const confirmBtn = document.getElementById('livora-confirm-confirm');
        const cancelBtn = document.getElementById('livora-confirm-cancel');
        const iconContainer = document.getElementById('livora-confirm-icon');

        // Set text content
        titleEl.textContent = options.title || 'Confirm Action';
        messageEl.textContent = options.message || 'Are you sure you want to proceed?';
        confirmBtn.textContent = options.confirmText || 'Confirm';
        cancelBtn.textContent = options.cancelText || 'Cancel';

        // Styling based on type
        const type = options.type || 'info';
        
        let btnClass = '';
        let iconBgClass = '';
        let iconColorClass = '';
        let iconSvg = '';

        if (type === 'danger') {
            btnClass = 'bg-rose-500 hover:bg-rose-600';
            iconBgClass = 'bg-rose-100';
            iconColorClass = 'text-rose-500';
            iconSvg = `<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>`;
        } else if (type === 'warning') {
            btnClass = 'bg-amber-500 hover:bg-amber-600';
            iconBgClass = 'bg-amber-100';
            iconColorClass = 'text-amber-500';
            iconSvg = `<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>`;
        } else {
            // info / primary
            btnClass = 'bg-[#7C6AD8] hover:bg-[#6b58c7]';
            iconBgClass = 'bg-[#F6F3FF]';
            iconColorClass = 'text-[#7C6AD8]';
            iconSvg = `<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>`;
        }

        confirmBtn.className = `flex-1 px-4 py-2 text-white text-sm font-semibold rounded-xl transition-colors focus:outline-none ${btnClass}`;
        iconContainer.className = `mx-auto w-12 h-12 rounded-full flex items-center justify-center mb-4 ${iconBgClass} ${iconColorClass}`;
        iconContainer.innerHTML = iconSvg;

        // Show modal
        container.classList.remove('hidden');
        
        // Trigger animations
        requestAnimationFrame(() => {
            backdrop.classList.remove('opacity-0');
            content.classList.remove('scale-95', 'opacity-0');
        });

        const close = (result) => {
            backdrop.classList.add('opacity-0');
            content.classList.add('scale-95', 'opacity-0');
            
            setTimeout(() => {
                container.classList.add('hidden');
                // Clean up event listeners by replacing nodes
                confirmBtn.replaceWith(confirmBtn.cloneNode(true));
                cancelBtn.replaceWith(cancelBtn.cloneNode(true));
                backdrop.replaceWith(backdrop.cloneNode(true));
                resolve(result);
            }, 200); // Matches transition duration
        };

        // Event listeners
        confirmBtn.addEventListener('click', () => close(true));
        cancelBtn.addEventListener('click', () => close(false));
        backdrop.addEventListener('click', () => close(false));
    });
};

window.showConfirmModal = showConfirmModal;
