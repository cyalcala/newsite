/*
 * CYRUSALCALA.COM — Progressive Enhancement Script
 * Zero tracking, zero dependencies. Core content, sample answers,
 * navigation, videos and links remain usable when scripts are disabled.
 */
(function () {
  'use strict';

  // 1. Accessible Mobile Menu (Escape closes & restores focus)
  const menuBtn = document.querySelector('[data-menu-toggle]');
  const menuDrawer = document.getElementById('mobile-menu');
  if (menuBtn && menuDrawer) {
    const setOpen = (open) => {
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuDrawer.hidden = !open;
    };
    menuBtn.addEventListener('click', () => {
      const next = menuBtn.getAttribute('aria-expanded') !== 'true';
      setOpen(next);
      if (next) {
        const firstLink = menuDrawer.querySelector('a');
        if (firstLink) firstLink.focus();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menuBtn.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
        menuBtn.focus();
      }
    });
    menuDrawer.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('a')) {
        setOpen(false);
      }
    });
  }

  // 2. Accessible Writing Sample Tabs (WAI-ARIA manual/roving activation + arrows + Home/End)
  document.querySelectorAll('[data-sample-tabs]').forEach((widget) => {
    const tabs = Array.from(widget.querySelectorAll('[role="tab"]'));
    const panels = Array.from(widget.querySelectorAll('[role="tabpanel"]'));
    if (!tabs.length || tabs.length !== panels.length) return;

    const activate = (index, moveFocus) => {
      const bounded = ((index % tabs.length) + tabs.length) % tabs.length;
      tabs.forEach((tab, i) => {
        const active = i === bounded;
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.tabIndex = active ? 0 : -1;
        panels[i].hidden = !active;
        panels[i].classList.toggle('is-active', active);
      });
      if (moveFocus) tabs[bounded].focus();
    };

    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => activate(i, false));
      tab.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          activate(i + 1, true);
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          activate(i - 1, true);
        } else if (event.key === 'Home') {
          event.preventDefault();
          activate(0, true);
        } else if (event.key === 'End') {
          event.preventDefault();
          activate(tabs.length - 1, true);
        }
      });
    });

    widget.setAttribute('data-tabs-ready', 'true');
    activate(0, false);
  });

  // 3. Copy Email with Graceful Manual Selection Fallback
  document.querySelectorAll('[data-copy-email]').forEach((btn) => {
    const email = btn.getAttribute('data-copy-email') || '';
    const container = btn.closest('[data-contact-box]') || btn.parentElement;
    const status = container ? container.querySelector('[data-copy-status]') : null;
    const manual = container ? container.querySelector('[data-manual-email]') : null;

    btn.addEventListener('click', async () => {
      if (!email) return;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(email);
          if (status) status.textContent = 'Copied ' + email + ' to your clipboard.';
          return;
        }
      } catch (_) {
        // Fall through to manual copy selection below.
      }
      if (manual) {
        manual.hidden = false;
        const code = manual.querySelector('code');
        if (code && window.getSelection) {
          const range = document.createRange();
          range.selectNodeContents(code);
          const sel = window.getSelection();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
      }
      if (status) status.textContent = 'Clipboard access is unavailable here. Select and copy: ' + email;
    });
  });

  // 4. Pause any other playing video when a second clip begins playback
  document.addEventListener(
    'play',
    (event) => {
      const active = event.target;
      if (!(active instanceof HTMLMediaElement)) return;
      document.querySelectorAll('video, audio').forEach((other) => {
        if (other !== active && !other.paused) {
          other.pause();
        }
      });
    },
    true
  );
})();
