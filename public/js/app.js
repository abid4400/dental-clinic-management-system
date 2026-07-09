/**
 * Global client-side behaviors: theme, sidebar, dropdowns, toasts, confirm
 * dialogs, global search, notifications, password visibility & strength.
 * Vanilla JS, no framework — progressive enhancement over server-rendered pages.
 */
(function () {
  'use strict';

  const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content || '';

  /** fetch() wrapper that always carries the CSRF token and JSON headers. */
  window.appFetch = function (url, options = {}) {
    return fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': csrfToken,
        ...(options.headers || {}),
      },
    });
  };

  /* ----- Theme (light / dark, persisted) ----- */
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const isDark = document.documentElement.classList.toggle('dark');
      localStorage.setItem('theme', isDark ? 'dark' : 'light');
      // Persist to profile so the preference follows the user (best-effort).
      window.appFetch('/settings/theme', {
        method: 'POST',
        body: JSON.stringify({ theme: isDark ? 'dark' : 'light' }),
      }).catch(() => {});
      document.dispatchEvent(new CustomEvent('themechange', { detail: { dark: isDark } }));
    });
  }

  /* ----- Mobile sidebar ----- */
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const sidebarToggle = document.getElementById('sidebar-toggle');
  function closeSidebar() {
    sidebar?.classList.add('-translate-x-full');
    backdrop?.classList.add('hidden');
  }
  sidebarToggle?.addEventListener('click', () => {
    sidebar?.classList.toggle('-translate-x-full');
    backdrop?.classList.toggle('hidden');
  });
  backdrop?.addEventListener('click', closeSidebar);

  /* ----- Dropdown menus ([data-dropdown]) ----- */
  document.querySelectorAll('[data-dropdown]').forEach((wrap) => {
    const toggle = wrap.querySelector('[data-dropdown-toggle]');
    const menu = wrap.querySelector('[data-dropdown-menu]');
    if (!toggle || !menu) return;
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasHidden = menu.classList.contains('hidden');
      document.querySelectorAll('[data-dropdown-menu]').forEach((m) => m.classList.add('hidden'));
      if (wasHidden) {
        menu.classList.remove('hidden');
        toggle.setAttribute('aria-expanded', 'true');
        menu.dispatchEvent(new CustomEvent('dropdown:open'));
      }
    });
  });
  document.addEventListener('click', () => {
    document.querySelectorAll('[data-dropdown-menu]').forEach((m) => m.classList.add('hidden'));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('[data-dropdown-menu]').forEach((m) => m.classList.add('hidden'));
      hideConfirm();
      closeSidebar();
    }
  });

  /* ----- Toasts: auto-dismiss server-rendered flash + JS API ----- */
  document.querySelectorAll('[data-toast]').forEach((t) => {
    setTimeout(() => {
      t.style.transition = 'opacity .3s, transform .3s';
      t.style.opacity = '0';
      t.style.transform = 'translateX(16px)';
      setTimeout(() => t.remove(), 300);
    }, 5000);
  });
  window.showToast = function (text, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const icons = {
      success: 'M4.5 12.75l6 6 9-13.5',
      error: 'M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z',
      info: 'M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z',
    };
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.setAttribute('data-toast', '');
    el.innerHTML =
      `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.6" stroke="currentColor" class="w-5 h-5 shrink-0"><path stroke-linecap="round" stroke-linejoin="round" d="${icons[type] || icons.info}"/></svg>` +
      `<p class="flex-1 text-sm"></p>` +
      `<button type="button" class="toast-close shrink-0" aria-label="Dismiss">✕</button>`;
    el.querySelector('p').textContent = text;
    el.querySelector('button').addEventListener('click', () => el.remove());
    container.appendChild(el);
    setTimeout(() => el.remove(), 5000);
  };

  /* ----- Confirmation dialog for destructive forms ([data-confirm]) ----- */
  const confirmModal = document.getElementById('confirm-modal');
  let pendingForm = null;
  function hideConfirm() {
    confirmModal?.classList.add('hidden');
    pendingForm = null;
  }
  if (confirmModal) {
    document.addEventListener('submit', (e) => {
      const form = e.target.closest('form[data-confirm]');
      if (!form || form.dataset.confirmed === 'true') return;
      e.preventDefault();
      pendingForm = form;
      document.getElementById('confirm-message').textContent =
        form.getAttribute('data-confirm') || 'This action cannot be undone.';
      confirmModal.classList.remove('hidden');
      confirmModal.querySelector('[data-confirm-accept]').focus();
    });
    confirmModal.querySelectorAll('[data-confirm-cancel]').forEach((b) => b.addEventListener('click', hideConfirm));
    confirmModal.querySelector('[data-confirm-accept]').addEventListener('click', () => {
      if (pendingForm) {
        pendingForm.dataset.confirmed = 'true';
        pendingForm.requestSubmit();
      }
      hideConfirm();
    });
  }

  /* ----- Loading overlay on full-page form submits ([data-loading]) ----- */
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form');
    if (!form || form.hasAttribute('data-no-loading') || e.defaultPrevented) return;
    if (form.hasAttribute('data-confirm') && form.dataset.confirmed !== 'true') return;
    document.getElementById('loading-overlay')?.classList.remove('hidden');
    // Disable submit button to prevent double submissions.
    const btn = form.querySelector('[type="submit"]');
    if (btn) setTimeout(() => (btn.disabled = true), 0);
  });
  window.addEventListener('pageshow', () => {
    document.getElementById('loading-overlay')?.classList.add('hidden');
    document.querySelectorAll('form [type="submit"]:disabled').forEach((b) => (b.disabled = false));
  });

  /* ----- Global instant search ----- */
  const searchInput = document.getElementById('global-search');
  const searchResults = document.getElementById('global-search-results');
  if (searchInput && searchResults) {
    let timer = null;
    let lastQuery = '';
    searchInput.addEventListener('input', () => {
      clearTimeout(timer);
      const q = searchInput.value.trim();
      if (q.length < 2) {
        searchResults.classList.add('hidden');
        searchInput.setAttribute('aria-expanded', 'false');
        return;
      }
      timer = setTimeout(async () => {
        lastQuery = q;
        try {
          const res = await window.appFetch(`/api/search?q=${encodeURIComponent(q)}`);
          const json = await res.json();
          if (lastQuery !== q) return; // stale response
          renderSearchResults(json.data || []);
        } catch (err) {
          /* network hiccup: keep quiet */
        }
      }, 250);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') searchResults.classList.add('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#global-search-wrap')) searchResults.classList.add('hidden');
    });

    function renderSearchResults(groups) {
      searchResults.innerHTML = '';
      searchInput.setAttribute('aria-expanded', 'true');
      searchResults.classList.remove('hidden');
      if (!groups.length) {
        searchResults.innerHTML = '<p class="px-3 py-4 text-sm text-slate-400 text-center">No results found</p>';
        return;
      }
      groups.forEach((group) => {
        const heading = document.createElement('p');
        heading.className = 'px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400';
        heading.textContent = group.label;
        searchResults.appendChild(heading);
        group.items.forEach((item) => {
          const a = document.createElement('a');
          a.href = item.href;
          a.setAttribute('role', 'option');
          a.className = 'block px-3 py-2 rounded-lg text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800';
          const title = document.createElement('span');
          title.className = 'block font-medium truncate';
          title.textContent = item.title;
          const sub = document.createElement('span');
          sub.className = 'block text-xs text-slate-400 truncate';
          sub.textContent = item.subtitle || '';
          a.append(title, sub);
          searchResults.appendChild(a);
        });
      });
    }
  }

  /* ----- Notifications dropdown (lazy-loaded) ----- */
  const notifList = document.getElementById('notif-dropdown-list');
  if (notifList) {
    const menu = notifList.closest('[data-dropdown-menu]');
    let loaded = false;
    menu?.addEventListener('dropdown:open', async () => {
      if (loaded) return;
      try {
        const res = await window.appFetch('/api/notifications?limit=7');
        const json = await res.json();
        loaded = true;
        notifList.innerHTML = '';
        const items = json.data || [];
        if (!items.length) {
          notifList.innerHTML = '<p class="px-4 py-6 text-center text-sm text-slate-400">You\'re all caught up 🎉</p>';
          return;
        }
        items.forEach((n) => {
          const a = document.createElement('a');
          a.href = n.link || '/notifications';
          a.className =
            'block px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors ' +
            (n.isRead ? 'opacity-60' : '');
          const title = document.createElement('p');
          title.className = 'text-sm font-medium text-slate-700 dark:text-slate-200';
          title.textContent = n.title;
          const meta = document.createElement('p');
          meta.className = 'text-xs text-slate-400 mt-0.5';
          meta.textContent = n.timeAgo || '';
          a.append(title, meta);
          notifList.appendChild(a);
        });
      } catch (err) {
        notifList.innerHTML = '<p class="px-4 py-6 text-center text-sm text-slate-400">Could not load notifications</p>';
      }
    });
  }

  /* ----- Show/hide password toggles ([data-password-toggle]) ----- */
  document.querySelectorAll('[data-password-toggle]').forEach((btn) => {
    const input = document.getElementById(btn.getAttribute('data-password-toggle'));
    if (!input) return;
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.querySelectorAll('[data-eye]').forEach((el) => el.classList.toggle('hidden'));
    });
  });

  /* ----- Password strength meter ([data-password-strength]) ----- */
  document.querySelectorAll('[data-password-strength]').forEach((input) => {
    const meter = document.getElementById(input.getAttribute('data-password-strength'));
    if (!meter) return;
    const bar = meter.querySelector('[data-strength-bar]');
    const label = meter.querySelector('[data-strength-label]');
    input.addEventListener('input', () => {
      const v = input.value;
      let score = 0;
      if (v.length >= 8) score++;
      if (v.length >= 12) score++;
      if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
      if (/\d/.test(v)) score++;
      if (/[^a-zA-Z0-9]/.test(v)) score++;
      const levels = [
        { w: '10%', c: 'bg-rose-500', t: 'Very weak' },
        { w: '25%', c: 'bg-rose-500', t: 'Weak' },
        { w: '50%', c: 'bg-amber-500', t: 'Fair' },
        { w: '75%', c: 'bg-lime-500', t: 'Good' },
        { w: '90%', c: 'bg-emerald-500', t: 'Strong' },
        { w: '100%', c: 'bg-emerald-600', t: 'Very strong' },
      ];
      const l = levels[Math.min(score, 5)];
      if (bar) {
        bar.className = `h-1.5 rounded-full transition-all duration-300 ${l.c}`;
        bar.style.width = v ? l.w : '0%';
      }
      if (label) label.textContent = v ? l.t : '';
    });
  });
})();
