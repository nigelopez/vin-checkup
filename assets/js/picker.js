/**
 * A drop-down list drawn in the site's own style.
 *
 * A native <select> opens the operating system's list, which looks like no part
 * of this page. `enhanceSelect()` keeps the <select> as the real form control
 * (its value, its change events, its options) and puts a button and a list of
 * our own in front of it, following the "select-only combobox" pattern:
 * arrow keys, Home/End, type-to-jump, Enter to choose, Escape to close.
 *
 * Touch devices keep the native control: phone and tablet pickers are built for
 * thumbs and are better than anything drawn in the page.
 */

import { esc } from './ui.js';

const FINE_POINTER = '(hover: hover) and (pointer: fine)';
const MAX_HEIGHT = 344;       // about eight and a half rows: the cut-off row says "this scrolls"
const HINT_FROM = 13;         // lists longer than this say "Type to jump"
const TYPE_RESET_MS = 700;
const CHEVRON = '<svg class="pick-chev" viewBox="0 0 12 8" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 1.5l5 5 5-5"/></svg>';

let serial = 0;
let openPicker = null; // only one list is open at a time

/**
 * @param {HTMLSelectElement} select
 * @param {object} [options]
 * @param {HTMLElement} [options.popHost]   positioned element the list hangs from (default: a wrapper put around the select)
 * @param {HTMLElement} [options.labelEl]   element that names the control (default: the select's <label>)
 * @param {boolean} [options.showValue]     print each option's value beside its label, e.g. "California  CA"
 * @returns {{ button: HTMLButtonElement, refresh: () => void, close: () => void } | null} null where the native control is kept
 */
export function enhanceSelect(select, { popHost = null, labelEl = null, showValue = false } = {}) {
  if (!select || select.dataset.pick === 'on') return null;
  if (!window.matchMedia(FINE_POINTER).matches) return null;

  const id = select.id || `pick-${++serial}`;
  const label = select.labels?.[0] || null;
  const naming = labelEl || label;
  if (naming && !naming.id) naming.id = `${id}-label`;

  let host = popHost;
  if (!host) {
    host = document.createElement('div');
    host.className = 'pick';
    select.before(host);
    host.append(select);
  }
  host.classList.add('pick-host');

  const button = document.createElement('button');
  button.type = 'button';
  button.id = `${id}-pick`;
  button.className = `${select.className} pick-btn`.trim();
  button.setAttribute('role', 'combobox');
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', `${id}-list`);
  if (naming) button.setAttribute('aria-labelledby', naming.id);
  if (select.getAttribute('aria-describedby')) button.setAttribute('aria-describedby', select.getAttribute('aria-describedby'));
  button.innerHTML = `<span class="pick-value"></span>${CHEVRON}`;
  const valueEl = button.firstElementChild;

  const pop = document.createElement('div');
  pop.className = 'pick-pop';
  pop.hidden = true;
  pop.innerHTML = `<p class="pick-hint" aria-hidden="true">Type to jump</p><ul class="pick-list" id="${id}-list" role="listbox"></ul>`;
  const hint = pop.firstElementChild;
  const list = pop.lastElementChild;
  if (naming) list.setAttribute('aria-labelledby', naming.id);

  select.after(button);
  host.append(pop);
  select.classList.add('pick-native');
  select.dataset.pick = 'on';
  select.tabIndex = -1;
  if (label) label.htmlFor = button.id;
  // Code that focuses the field (validation, "first field" on a new screen) lands on the visible control.
  select.focus = (focusOptions) => button.focus(focusOptions);

  let items = [];   // [{ value, label, el }]
  let active = -1;
  let typed = '';
  let typedAt = 0;
  const isOpen = () => !pop.hidden;

  function refresh() {
    const option = select.selectedOptions[0];
    valueEl.textContent = option ? option.textContent : '';
    button.classList.toggle('is-empty', !select.value);
    if (select.getAttribute('aria-invalid') === 'true') button.setAttribute('aria-invalid', 'true'); else button.removeAttribute('aria-invalid');
    button.disabled = select.disabled;
  }

  function setActive(index, { scroll = 'nearest' } = {}) {
    if (!items.length) return;
    active = Math.max(0, Math.min(items.length - 1, index));
    items.forEach((item, i) => item.el.classList.toggle('is-active', i === active));
    const el = items[active].el;
    button.setAttribute('aria-activedescendant', el.id);
    // Scroll the list only, never the page.
    if (scroll === 'center') list.scrollTop = el.offsetTop - (list.clientHeight - el.offsetHeight) / 2;
    else if (scroll === 'nearest') {
      if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
      else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
    }
  }

  function place() {
    const rect = host.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    pop.style.maxHeight = '';
    const wanted = Math.min(MAX_HEIGHT, pop.scrollHeight);
    const up = below < Math.min(wanted, 230) && above > below;
    pop.classList.toggle('is-up', up);
    pop.style.maxHeight = `${Math.max(150, Math.min(MAX_HEIGHT, up ? above : below))}px`;
  }

  function open(startAt) {
    if (isOpen() || select.disabled) return;
    openPicker?.close();
    openPicker = api;
    const options = [...select.options].filter((option) => option.value !== '');
    list.innerHTML = options.map((option, index) => `
      <li class="pick-opt" role="option" id="${id}-opt-${index}" aria-selected="${option.value === select.value}">
        <span class="pick-opt-label">${esc(option.textContent)}</span>${showValue ? `<span class="pick-opt-code">${esc(option.value)}</span>` : ''}
      </li>`).join('');
    items = options.map((option, index) => ({ value: option.value, label: option.textContent.trim(), el: list.children[index] }));
    hint.hidden = items.length < HINT_FROM;
    pop.hidden = false;
    place();
    button.setAttribute('aria-expanded', 'true');
    host.classList.add('is-open');
    const selected = items.findIndex((item) => item.value === select.value);
    setActive(startAt ?? (selected >= 0 ? selected : 0), { scroll: 'center' });
    document.addEventListener('pointerdown', onOutsidePointer, true);
    window.addEventListener('resize', close);
  }

  function close() {
    if (!isOpen()) return;
    pop.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-activedescendant');
    host.classList.remove('is-open');
    document.removeEventListener('pointerdown', onOutsidePointer, true);
    window.removeEventListener('resize', close);
    if (openPicker === api) openPicker = null;
    typed = '';
  }

  function choose(index) {
    const item = items[index];
    close();
    if (!item || item.value === select.value) return;
    select.value = item.value;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    refresh();
  }

  function onOutsidePointer(event) {
    if (!host.contains(event.target) && !button.contains(event.target) && event.target !== label && !label?.contains(event.target)) close();
  }

  /** Typing letters jumps to the first match; the same letter again steps through its matches. */
  function typeAhead(char) {
    const now = Date.now();
    typed = now - typedAt > TYPE_RESET_MS ? char : typed + char;
    typedAt = now;
    const repeated = typed.length > 1 && [...typed].every((c) => c === typed[0]);
    const query = (repeated ? typed[0] : typed).toLowerCase();
    const from = repeated || typed.length === 1 ? active + 1 : active;
    for (let step = 0; step < items.length; step++) {
      const index = (Math.max(0, from) + step) % items.length;
      if (items[index].label.toLowerCase().startsWith(query)) { setActive(index); return; }
    }
  }

  button.addEventListener('click', () => { if (isOpen()) close(); else open(); });

  button.addEventListener('keydown', (event) => {
    const { key } = event;
    if (event.ctrlKey || event.metaKey) return;
    const printable = key.length === 1 && key !== ' ' && !event.altKey;

    if (!isOpen()) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') { event.preventDefault(); open(); }
      else if (key === 'Home') { event.preventDefault(); open(0); }
      else if (key === 'End') { event.preventDefault(); open(Number.MAX_SAFE_INTEGER); }
      else if (printable) { event.preventDefault(); open(); typeAhead(key); }
      return;
    }

    if (key === 'ArrowDown') { event.preventDefault(); if (event.altKey) choose(active); else setActive(active + 1); }
    else if (key === 'ArrowUp') { event.preventDefault(); if (event.altKey) choose(active); else setActive(active - 1); }
    else if (key === 'Home') { event.preventDefault(); setActive(0); }
    else if (key === 'End') { event.preventDefault(); setActive(items.length - 1); }
    else if (key === 'PageDown') { event.preventDefault(); setActive(active + 8); }
    else if (key === 'PageUp') { event.preventDefault(); setActive(active - 8); }
    else if (key === 'Enter' || key === ' ') { event.preventDefault(); choose(active); }
    else if (key === 'Tab') choose(active); // keeps the highlighted row, and focus moves on as usual
    else if (key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } // close the list, not a dialog around it
    else if (printable) { event.preventDefault(); typeAhead(key); }
  });

  // Tabbing or clicking away to another control closes the list.
  button.addEventListener('focusout', (event) => { if (event.relatedTarget && !host.contains(event.relatedTarget)) close(); });

  pop.addEventListener('mousedown', (event) => event.preventDefault()); // focus stays on the button while the list is used
  list.addEventListener('mousemove', (event) => {
    const el = event.target.closest('.pick-opt');
    const index = el ? items.findIndex((item) => item.el === el) : -1;
    if (index >= 0 && index !== active) setActive(index, { scroll: 'none' });
  });
  list.addEventListener('click', (event) => {
    const el = event.target.closest('.pick-opt');
    if (el) choose(items.findIndex((item) => item.el === el));
  });

  // Options, validity or the disabled state changed from outside (e.g. the day list follows the month).
  new MutationObserver(refresh).observe(select, { attributes: true, attributeFilter: ['aria-invalid', 'disabled'], childList: true, subtree: true });
  select.addEventListener('change', refresh);

  const api = { button, refresh, close };
  refresh();
  return api;
}
