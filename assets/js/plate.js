/**
 * Search by license plate: the two tabs over the search box, and the plate form.
 *
 * VIN is the main way in. The plate form sits behind its own tab and only
 * opens when the visitor clicks "Search by plate". The whole feature stays off
 * (no tabs, VIN search exactly as before) until a relay address is set in
 * assets/js/config.js → plateLookup.
 *
 * Rules live in plate-logic.js; this file only draws.
 */

import { CONFIG } from './config.js';
import { validateVin } from './vin.js';
import { US_STATES, stateNameOf, normalizePlate, validatePlate, resolveEndpoint, plateRequestUrl, readPlateResponse, explainPlateResult } from './plate-logic.js';
import { $, $$, esc, icon, track, prefersReducedMotion } from './ui.js';
import { enhanceSelect } from './picker.js';

const TIMEOUT_MS = 95_000; // the provider asks callers to allow 90 s for the first lookup of a plate
const SLOW_AFTER_MS = 6000;
const STATE_KEY = 'vc.plateState';

const search = $('#search');
const tabList = $('#search-tabs');
const form = $('#plate-form');
const input = $('#plate-input');
const select = $('#plate-state');
const submitButton = form ? $('.vin-submit', form) : null;
const statusBox = $('#plate-status');
const errorBox = $('#plate-error');

let endpoint = '';
let onVin = () => {};
let lookup = null; // the search in flight: { controller, timedOut }

const DEFAULT_STATUS = '<span>Plate number + the state that issued it · spaces and dashes don’t matter</span>';

/* ─────────────────────────────────── Tabs ───────────────────────────────────── */

export const activeSearchTab = () => search?.dataset.tab || 'vin';

/** Shows one of the two search panels. `focus` puts the cursor in its field. */
export function showSearchTab(name, { focus = false } = {}) {
  if (!search || (name === 'plate' && !endpoint)) return;
  $$('.search-tab', tabList).forEach((tab) => {
    const on = tab.dataset.tab === name;
    tab.classList.toggle('is-active', on);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
  });
  $('#panel-vin').hidden = name !== 'vin';
  $('#panel-plate').hidden = name !== 'plate';
  if (search.dataset.tab !== name) {
    search.dataset.tab = name;
    if (name === 'plate') track('plate_open');
  }
  if (focus) (name === 'plate' ? input : $('#vin-input')).focus({ preventScroll: true });
}

/* ──────────────────────────────── The plate form ────────────────────────────── */

function paintTag() {
  const plate = normalizePlate(input.value);
  $('#plate-tag').classList.toggle('is-empty', !plate);
  $('#plate-tag-number').textContent = plate; // empty → the stylesheet draws a ghost example
  // The drawn plate is narrow: the one long name gets its everyday short form.
  $('#plate-tag-state').textContent = select.value === 'DC' ? 'Washington DC' : stateNameOf(select.value) || 'State';
  select.classList.toggle('is-empty', !select.value);
}

function setBusy(on) {
  form.classList.toggle('is-busy', on);
  form.setAttribute('aria-busy', String(on));
  // aria-disabled, not disabled: a disabled button would drop keyboard focus mid-search.
  submitButton.setAttribute('aria-disabled', String(on));
}

function clearError() {
  errorBox.hidden = true;
  errorBox.innerHTML = '';
  form.classList.remove('has-error');
  input.setAttribute('aria-invalid', 'false');
  select.setAttribute('aria-invalid', 'false');
}

function showError({ title, message, field }) {
  errorBox.innerHTML = `
    ${icon('alert')}
    <div>
      <strong>${esc(title)}</strong>
      <p>${esc(message)}</p>
    </div>`;
  errorBox.hidden = false;
  form.classList.add('has-error');
  requestAnimationFrame(() => errorBox.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }));
  if (field === 'plate') input.setAttribute('aria-invalid', 'true');
  if (field === 'state') select.setAttribute('aria-invalid', 'true');
}

/** Stops a search that is still running, e.g. because a VIN search took over. */
export function cancelPlateSearch() {
  if (!lookup) return;
  lookup.controller.abort();
  lookup = null;
  setBusy(false);
  statusBox.innerHTML = DEFAULT_STATUS;
}

async function runSearch() {
  if (lookup) return; // one at a time; the button says so while it waits
  const check = validatePlate({ plate: input.value, state: select.value });
  clearError();
  if (!check.ok) {
    showError(check);
    (check.field === 'state' ? select : input).focus();
    track('plate_invalid', { field: check.field });
    return;
  }

  const { plate, state } = check;
  const where = stateNameOf(state);
  input.value = plate;
  paintTag();

  const mine = { controller: new AbortController(), timedOut: false };
  lookup = mine;
  setBusy(true);
  statusBox.innerHTML = `<span class="chip"><i></i>Looking up ${esc(plate)} in ${esc(where)}…</span>`;
  const slow = setTimeout(() => {
    if (lookup === mine) statusBox.innerHTML = `<span class="chip"><i></i>Still looking up ${esc(plate)}…</span><span>The first search for a plate can take 10 seconds or more.</span>`;
  }, SLOW_AFTER_MS);
  const timer = setTimeout(() => { mine.timedOut = true; mine.controller.abort(); }, TIMEOUT_MS);
  track('plate_search', { state });

  let result;
  try {
    const response = await fetch(plateRequestUrl(endpoint, { plate, state }, document.baseURI), { signal: mine.controller.signal, headers: { Accept: 'application/json' } });
    result = readPlateResponse(response.status, await response.json().catch(() => null));
  } catch {
    result = { kind: 'error', code: mine.timedOut ? 'timeout' : 'network' };
  } finally {
    clearTimeout(slow);
    clearTimeout(timer);
  }
  if (lookup !== mine) return; // cancelled, or replaced by a newer search
  lookup = null;
  setBusy(false);

  // The plate record must hold a VIN the free check can actually run.
  if (result.kind === 'found' && !validateVin(result.vin).ok) result = { kind: 'error', code: 'bad_vin' };

  if (result.kind !== 'found') {
    statusBox.innerHTML = DEFAULT_STATUS;
    showError(explainPlateResult(result, { plate, state }));
    track('plate_result', { state, outcome: result.kind === 'none' ? 'none' : result.code });
    return;
  }

  statusBox.innerHTML = `<span class="chip is-good">${icon('check')}${esc(plate)} · ${esc(state)} is VIN <span translate="no">${esc(result.vin)}</span></span>`;
  track('plate_result', { state, outcome: 'found' });
  onVin({ vin: result.vin, plate, state });
}

function onPlateInput() {
  const before = input.value;
  const clean = normalizePlate(before);
  if (clean !== before) {
    const caret = input.selectionStart;
    input.value = clean;
    if (document.activeElement === input && caret !== null) {
      const next = Math.max(0, Math.min(clean.length, caret - (before.length - clean.length)));
      try { input.setSelectionRange(next, next); } catch { /* not supported on this input type */ }
    }
  }
  clearError();
  if (!lookup) statusBox.innerHTML = DEFAULT_STATUS;
  paintTag();
}

function rememberedState() {
  try { return localStorage.getItem(STATE_KEY) || ''; } catch { return ''; }
}

/**
 * Turns the feature on if a relay is configured. Returns whether it did.
 * @param {{ onVin: (match: { vin: string, plate: string, state: string }) => void }} options
 */
export function initPlate(options = {}) {
  endpoint = resolveEndpoint(CONFIG.plateLookup, window.location.hostname);
  if (!endpoint || !search || !form) return false;
  onVin = options.onVin || onVin;

  // Tabs
  tabList.hidden = false;
  $('#panel-vin').setAttribute('role', 'tabpanel');
  $('#panel-vin').setAttribute('aria-labelledby', 'tab-vin');
  $('#panel-plate').setAttribute('role', 'tabpanel');
  $('#panel-plate').setAttribute('aria-labelledby', 'tab-plate');
  $$('[data-plate-only]').forEach((el) => { el.hidden = false; });
  const tabs = $$('.search-tab', tabList);
  tabs.forEach((tab, index) => {
    // A click opens the panel and puts the cursor in its field, ready to type.
    tab.addEventListener('click', () => showSearchTab(tab.dataset.tab, { focus: true }));
    tab.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      const next = tabs[(index + step + tabs.length) % tabs.length];
      showSearchTab(next.dataset.tab);
      next.focus();
    });
  });

  // Form
  select.insertAdjacentHTML('beforeend', US_STATES.map(([code, name]) => `<option value="${esc(code)}">${esc(name)}</option>`).join(''));
  const saved = rememberedState();
  if (US_STATES.some(([code]) => code === saved)) select.value = saved;
  statusBox.innerHTML = DEFAULT_STATUS;
  paintTag();
  // Our own list instead of the operating system's (touch devices keep theirs).
  enhanceSelect(select, { popHost: select.closest('.plate-state'), labelEl: $('#plate-state-label'), showValue: true });

  input.addEventListener('input', onPlateInput);
  select.addEventListener('change', () => {
    clearError();
    paintTag();
    try { localStorage.setItem(STATE_KEY, select.value); } catch { /* private mode */ }
  });
  form.addEventListener('submit', (event) => { event.preventDefault(); runSearch(); });
  return true;
}
