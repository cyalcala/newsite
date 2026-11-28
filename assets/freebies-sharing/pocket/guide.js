'use strict';
(() => {
  const cards = Array.from(document.querySelectorAll('.card'));
  const links = Array.from(document.querySelectorAll('.moves a'));
  const canonical = 'https://cyrusalcala.com/freebies/lab/prompt-builder/pocket-guide/';

  function selectFromHash() {
    const selected = cards.find(card => '#' + card.id === location.hash) || cards[0];
    for (const card of cards) card.hidden = card !== selected;
    for (const link of links) {
      if (link.hash === '#' + selected.id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }

  async function copy(text, card, message) {
    const status = card.querySelector('.status');
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = message;
    } catch {
      const field = document.createElement('textarea');
      field.value = text;
      field.readOnly = true;
      field.setAttribute('aria-label', 'Text to copy manually');
      status.replaceChildren('Select and copy the text below.', field);
      field.focus();
      field.select();
    }
  }

  for (const card of cards) {
    const notes = card.querySelector('textarea');
    const context = card.querySelector('input');
    const output = card.querySelector('.out textarea');
    const result = card.querySelector('.out');
    const status = card.querySelector('.status');
    function invalidate() {
      result.hidden = true;
      output.value = '';
      status.replaceChildren();
      notes.setCustomValidity('');
    }
    notes.addEventListener('input', invalidate);
    context.addEventListener('input', invalidate);
    card.querySelector('[data-action="prompt"]').addEventListener('click', () => {
      if (!notes.value.trim()) {
        notes.setCustomValidity('Add your rough notes first.');
        notes.reportValidity();
        return;
      }
      const parts = [card.querySelector('.ask').textContent];
      if (context.value.trim()) parts.push('Audience and constraints\n' + context.value.trim());
      parts.push('Use the material below as source notes. Flag missing facts. Keep any assumptions visible.',
        'My material\n' + notes.value.trim());
      output.value = parts.join('\n\n');
      result.hidden = false;
      status.replaceChildren();
      output.focus();
    });
    card.querySelector('[data-action="copy"]').addEventListener('click', () => copy(output.value, card, 'Prompt copied.'));
    card.querySelector('[data-action="example"]').addEventListener('click', () => {
      const text = [card.querySelector('.example').textContent, card.querySelector('.lines').textContent,
        'Check it yourself', card.querySelector('.check p').textContent].join('\n\n');
      copy(text, card, 'Worked example copied.');
    });
    card.querySelector('[data-action="share"]')?.addEventListener('click', () => copy(canonical + '#' + card.id, card, 'Example link copied. Your notes stay private.'));
  }
  document.documentElement.classList.add('interactive');
  selectFromHash();
  window.addEventListener('hashchange', selectFromHash);
})();
