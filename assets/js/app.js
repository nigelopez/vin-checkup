/**
 * Page controller: the search box and its live 17-cell strip, the lookup
 * pipeline (validate → decode → recalls / complaints / ratings in parallel),
 * URL sync (?vin=…) and the small interactive pieces of the landing page.
 * Search by plate (plate.js) ends in the same pipeline: it finds the VIN first.
 */

import { CONFIG } from './config.js';
import { VIN_LENGTH, VIN_SEGMENTS, normalizeVin, validateVin, describeSlots, modelYearFromVin, originFromVin, lookalikeCharacters } from './vin.js';
import { decodeVin, fetchRecalls, fetchComplaints, fetchSafetyRatings } from './nhtsa.js';
import * as report from './report.js';
import { initUpsells, setUpsellVehicle } from './quiz.js';
import { initPlate, showSearchTab, cancelPlateSearch } from './plate.js';
import { $, $$, esc, icon, toast, copyText, track, scrollToElement, prefersReducedMotion } from './ui.js';

const form = $('#vin-form');
const input = $('#vin-input');
const strip = $('#vin-strip');
const readout = $('#vin-readout');
const errorBox = $('#vin-error');
const counter = $('#vin-count');
const reportEl = $('#report');
const cover = $('#report-cover');
const nav = $('#report-nav');
const layout = $('#report-layout');

const MAX_TYPED = 20; // room to show a "too long" message instead of silently cutting a pasted VIN
const DEFAULT_TITLE = document.title;

let current = null; // { vin, controller, vehicle, plate } — plate is set when the VIN came from a plate search
const cache = new Map(); // vin → { vehicle, recalls, complaints, ratings }

/* ───────────────────────────── The 17-cell strip ────────────────────────────── */

function buildStrip() {
  strip.innerHTML = VIN_SEGMENTS.map((segment) => `
    <div class="vin-seg" data-seg="${segment.key}" title="${esc(segment.title)}: ${esc(segment.help)}">
      <div class="vin-cells">${Array.from({ length: segment.to - segment.from }, () => '<span class="vin-cell"></span>').join('')}</div>
      <div class="vin-seg-label">${esc(segment.label)}</div>
    </div>`).join('');
}

let lastVin = '';

function paintStrip(vin, lookalikes = []) {
  const cells = $$('.vin-cell', strip);
  const marked = new Set(lookalikes.map((l) => l.position - 1));
  describeSlots(vin).forEach((slot, index) => {
    const cell = cells[index];
    const changed = cell.textContent !== slot.char;
    cell.textContent = slot.char;
    cell.className = `vin-cell${slot.state === 'empty' ? '' : ` is-${slot.state}`}${marked.has(index) ? ' is-lookalike' : ''}${changed && slot.char && vin.length >= lastVin.length ? ' is-new' : ''}`;
  });
  const activeIndex = Math.min(vin.length, VIN_LENGTH - 1);
  $$('.vin-seg', strip).forEach((seg) => {
    const def = VIN_SEGMENTS.find((s) => s.key === seg.dataset.seg);
    seg.classList.toggle('is-active', vin.length > 0 && vin.length < VIN_LENGTH && activeIndex >= def.from && activeIndex < def.to);
  });
  lastVin = vin;
}

function paintReadout(vin) {
  if (!vin) {
    readout.innerHTML = '<span>17 characters · letters and numbers · never I,&nbsp;O&nbsp;or&nbsp;Q</span>';
    return;
  }
  const chips = [];
  const origin = originFromVin(vin);
  if (origin) chips.push(`<span class="chip"><i></i>${esc(vin.length >= 2 && origin.country ? `Built in ${/^(United|Netherlands|Czech|Philippines)/.test(origin.country) ? 'the ' : ''}${origin.country}` : origin.country || origin.region)}</span>`);
  const year = modelYearFromVin(vin);
  if (year) chips.push(`<span class="chip"><i></i>Model year ${year}</span>`);
  if (vin.length === VIN_LENGTH) {
    const check = validateVin(vin);
    if (check.ok) chips.push(`<span class="chip is-good">${icon('check')}Check digit valid</span>`);
    else if (check.code === 'check_digit') chips.push(`<span class="chip is-bad">${icon('x')}Check digit doesn’t match</span>`);
  } else if (vin.length < VIN_LENGTH) {
    const left = VIN_LENGTH - vin.length;
    chips.push(`<span>${left} more ${left === 1 ? 'character' : 'characters'}</span>`);
  }
  readout.innerHTML = chips.join('');
}

function paintCounter(vin) {
  counter.textContent = `${vin.length}/${VIN_LENGTH}`;
  counter.classList.toggle('is-full', vin.length === VIN_LENGTH);
  counter.classList.toggle('is-over', vin.length > VIN_LENGTH);
}

/* ─────────────────────────────── Validation UI ──────────────────────────────── */

function clearError() {
  errorBox.hidden = true;
  errorBox.innerHTML = '';
  form.classList.remove('has-error');
  input.setAttribute('aria-invalid', 'false');
}

function showError(result, vin) {
  const lookalikes = result.code === 'check_digit' ? (result.lookalikes || []) : [];
  errorBox.innerHTML = `
    ${icon('alert')}
    <div>
      <strong>${esc(result.title)}</strong>
      <p>${esc(result.message)}</p>
      ${lookalikes.length ? `<div class="lookalikes">Worth a second look:${lookalikes.slice(0, 5).map((l) => `<span>#${l.position} “${esc(l.char)}” or “${esc(l.mistakenFor)}”?</span>`).join('')}</div>` : ''}
    </div>`;
  errorBox.hidden = false;
  form.classList.add('has-error');
  // The message sits under the strip; make sure it isn't left below the fold.
  requestAnimationFrame(() => errorBox.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }));
  input.setAttribute('aria-invalid', 'true');
  paintStrip(vin.slice(0, VIN_LENGTH), lookalikes);
  track('invalid', { code: result.code });
}

function onInput() {
  const before = input.value;
  const { vin, swaps } = normalizeVin(before);
  const trimmed = vin.slice(0, MAX_TYPED);
  if (trimmed !== before) {
    const caret = input.selectionStart;
    input.value = trimmed;
    // Keep the caret where it was unless characters were removed before it.
    if (document.activeElement === input && caret !== null) {
      const removed = before.length - trimmed.length;
      const next = Math.max(0, Math.min(trimmed.length, caret - (removed > 0 ? removed : 0)));
      try { input.setSelectionRange(next, next); } catch { /* not supported on this input type */ }
    }
  }
  clearError();
  paintStrip(trimmed.slice(0, VIN_LENGTH));
  paintReadout(trimmed);
  paintCounter(trimmed);
  if (swaps.length) {
    const unique = [...new Set(swaps.map((s) => `${s.from} → ${s.to}`))].join(', ');
    toast(`VINs never use I, O or Q — changed ${unique}`);
  }
}

/* ──────────────────────────────── Lookup pipeline ───────────────────────────── */

function setState(state) {
  document.body.dataset.state = state;
  form.classList.toggle('is-busy', state === 'loading');
  $('.vin-submit', form).disabled = state === 'loading';
}

function syncUrl(vin, push) {
  const url = new URL(window.location.href);
  if (vin) url.searchParams.set('vin', vin); else url.searchParams.delete('vin');
  url.hash = '';
  if (url.toString() === window.location.href) return;
  if (push) history.pushState({ vin }, '', url); else history.replaceState({ vin }, '', url);
}

/** Counts for the section nav; nothing is shown for a search that could not run. */
const navCounts = (data) => ({
  recalls: data.recalls && data.recalls.status !== 'unavailable' ? data.recalls.items.length : undefined,
  complaints: data.complaints && data.complaints.status !== 'unavailable' ? data.complaints.stats.total : undefined,
});

function showReport(vehicle, data) {
  report.renderCover(cover, vehicle, { plate: current?.plate });
  report.renderNav(nav, navCounts(data));
  report.renderGlance($('#r-glance'), vehicle, data);
  report.renderSpecs($('#r-specs'), vehicle);
  report.renderRecalls($('#r-recalls'), vehicle, data.recalls);
  report.renderComplaints($('#r-complaints'), vehicle, data.complaints);
  report.renderRatings($('#r-ratings'), vehicle, data.ratings);
  report.renderSource($('#report-source'), vehicle);
  setUpsellVehicle(vehicle);
  nav.hidden = false;
  layout.hidden = false;
  document.title = `${vehicle.title} — Free VIN Report | ${CONFIG.brand}`;
}

function revealReport(focus) {
  reportEl.hidden = false;
  if (!focus) return;
  requestAnimationFrame(() => {
    scrollToElement($('.hero'), 0);
    const heading = $('#report-title');
    // Move keyboard and screen-reader focus to the result without a second scroll jump.
    heading?.focus({ preventScroll: true });
    const top = $('#search').getBoundingClientRect().top + window.scrollY - 16;
    window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  });
}

async function run(vin, { push = true, focus = true, plate = null } = {}) {
  current?.controller.abort();
  const controller = new AbortController();
  const lookup = { vin, controller, vehicle: null, plate };
  // A VIN typed, picked or opened from a link takes over from the plate tab.
  if (!plate) { cancelPlateSearch(); showSearchTab('vin'); }
  current = lookup;
  const { signal } = controller;
  const stale = () => current !== lookup;

  input.value = vin;
  paintStrip(vin); paintReadout(vin); paintCounter(vin); clearError();
  form.classList.remove('is-editing');
  syncUrl(vin, push);
  track('search');

  // Served from this session's cache: no waiting at all.
  const cached = cache.get(vin);
  if (cached?.vehicle && cached.recalls && cached.complaints && cached.ratings) {
    lookup.vehicle = cached.vehicle;
    showReport(cached.vehicle, cached);
    setState('report');
    revealReport(focus);
    return;
  }

  setState('loading');
  nav.hidden = true;
  layout.hidden = true;
  report.renderLoading(cover, vin);
  revealReport(focus);

  let vehicle;
  try {
    vehicle = await decodeVin(vin, { signal });
  } catch (error) {
    if (error?.name === 'AbortError' || stale()) return;
    report.renderFailure(cover, { vin, kind: 'network' });
    setState('error');
    document.title = DEFAULT_TITLE;
    track('error', { stage: 'decode' });
    $('#report-title')?.focus({ preventScroll: true });
    return;
  }
  if (stale()) return;

  if (vehicle.status === 'unknown') {
    report.renderFailure(cover, { vin, kind: 'unknown', notes: vehicle.notes });
    setState('error');
    document.title = DEFAULT_TITLE;
    track('unknown');
    $('#report-title')?.focus({ preventScroll: true });
    return;
  }

  lookup.vehicle = vehicle;
  const data = { vehicle, recalls: undefined, complaints: undefined, ratings: undefined };
  cache.set(vin, data);
  showReport(vehicle, data);
  setState('report');
  if (focus) $('#report-title')?.focus({ preventScroll: true });
  track('report', { year: vehicle.year, make: vehicle.make, model: vehicle.model, decode: vehicle.status });

  // The three model-level lookups run side by side and paint as each one lands.
  const settle = (key, promise, render) => promise.then((result) => {
    data[key] = result;
    if (stale()) return;
    render(result);
    report.renderGlance($('#r-glance'), vehicle, data);
    report.renderNav(nav, navCounts(data));
  }).catch((error) => {
    if (error?.name === 'AbortError') { cache.delete(vin); return; }
    data[key] = { status: 'unavailable', reason: 'network', items: [], matched: [], variants: [], stats: { total: 0, crashes: 0, fires: 0, injuries: 0, deaths: 0, components: [] } };
    if (stale()) return;
    render(data[key]);
    report.renderGlance($('#r-glance'), vehicle, data);
  });

  settle('recalls', fetchRecalls(vehicle, { signal }), (r) => report.renderRecalls($('#r-recalls'), vehicle, r));
  settle('complaints', fetchComplaints(vehicle, { signal }), (r) => report.renderComplaints($('#r-complaints'), vehicle, r));
  settle('ratings', fetchSafetyRatings(vehicle, { signal }), (r) => report.renderRatings($('#r-ratings'), vehicle, r));
}

function resetToLanding({ push = false } = {}) {
  current?.controller.abort();
  current = null;
  reportEl.hidden = true;
  setState('idle');
  document.title = DEFAULT_TITLE;
  syncUrl('', push);
}

function submit(raw, options) {
  const { vin } = normalizeVin(raw);
  input.value = vin.slice(0, MAX_TYPED);
  paintCounter(vin);
  const result = validateVin(vin);
  if (!result.ok) {
    showError(result, vin);
    paintReadout(vin);
    input.focus();
    return false;
  }
  run(vin, options);
  return true;
}

/* ─────────────────────────────────── Wiring ─────────────────────────────────── */

function initSearch() {
  buildStrip();
  paintStrip(''); paintReadout(''); paintCounter('');

  input.addEventListener('input', onInput);
  input.addEventListener('focus', () => { if (document.body.dataset.state !== 'idle') form.classList.add('is-editing'); });
  input.addEventListener('blur', () => { setTimeout(() => { if (!form.contains(document.activeElement)) form.classList.remove('is-editing'); }, 150); });
  form.addEventListener('submit', (event) => { event.preventDefault(); submit(input.value); });

  // Search by plate: finds the VIN, then hands over to the same lookup.
  initPlate({ onVin: ({ vin, plate, state }) => run(vin, { plate: { plate, state } }) });

  $('#sample-list').innerHTML = CONFIG.sampleVins.map((sample) => `
    <button class="sample" type="button" data-sample="${esc(sample.vin)}">${icon('car')}${esc(sample.label)}</button>`).join('');

  document.addEventListener('click', (event) => {
    const sample = event.target.closest('[data-sample]');
    if (sample) { submit(sample.dataset.sample); return; }

    if (event.target.closest('[data-retry]') && current) { run(current.vin, { push: false, plate: current.plate }); return; }

    if (event.target.closest('[data-edit-vin], [data-focus-search]')) {
      event.preventDefault();
      scrollToElement($('#top'), 0);
      showSearchTab('vin');
      input.focus({ preventScroll: true });
      input.select();
      return;
    }

    const copyVin = event.target.closest('[data-copy-vin]');
    if (copyVin && current?.vin) {
      copyText(current.vin).then((ok) => toast(ok ? 'VIN copied' : 'Couldn’t copy — select the VIN and copy it manually'));
      return;
    }
    if (event.target.closest('[data-copy-link]') && current?.vin) {
      // Phones get the native share sheet; everywhere else the link is copied.
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        navigator.share({ title: document.title, url: window.location.href }).catch(() => { /* dismissed */ });
        return;
      }
      copyText(window.location.href).then((ok) => toast(ok ? 'Link to this report copied' : 'Couldn’t copy the link'));
      return;
    }

    const opener = event.target.closest('[data-open-dialog]');
    if (opener) { $(`#${opener.dataset.openDialog}`)?.showModal(); return; }
    if (event.target.closest('[data-close-dialog]')) { event.target.closest('dialog')?.close(); return; }
    // Click on the backdrop closes a small dialog (the page-sized quote form has no backdrop).
    if (event.target instanceof HTMLDialogElement && event.target.open && event.target.matches('.modal')) event.target.close();
  });

  window.addEventListener('popstate', () => {
    const vin = new URLSearchParams(window.location.search).get('vin');
    // Same report (an in-page anchor, or the quote form closing): nothing to redraw.
    if (vin && current?.vin === vin && document.body.dataset.state === 'report') return;
    if (vin && validateVin(normalizeVin(vin).vin).ok) run(normalizeVin(vin).vin, { push: false, focus: false });
    else { resetToLanding(); input.value = ''; onInput(); }
  });

  // Deep link: /?vin=XXXXXXXXXXXXXXXXX opens the report directly.
  const initial = new URLSearchParams(window.location.search).get('vin');
  if (initial) submit(initial, { push: false, focus: false });
}

/** Highlight the section in view on the sticky report nav. */
function initReportNav() {
  const ids = ['r-glance', 'r-specs', 'r-recalls', 'r-complaints', 'r-ratings', 'history', 'insurance'];
  const visible = new Map();
  let lastActive = null;
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => visible.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0));
    const top = ids.find((id) => (visible.get(id) || 0) > 0);
    $$('a', nav).forEach((link) => link.classList.toggle('is-active', link.getAttribute('href') === `#${top}`));
    if (top === lastActive) return;
    lastActive = top;
    // On narrow screens the nav scrolls sideways: keep the current section's tab in view.
    const link = nav.querySelector('a.is-active');
    const list = nav.querySelector('ul');
    if (!link || !list || list.scrollWidth <= list.clientWidth) return;
    const left = list.scrollLeft + link.getBoundingClientRect().left - list.getBoundingClientRect().left - (list.clientWidth - link.offsetWidth) / 2;
    list.scrollTo({ left: Math.max(0, left), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, { rootMargin: '-110px 0px -55% 0px', threshold: [0, 0.01] });
  ids.forEach((id) => { const el = document.getElementById(id); if (el) observer.observe(el); });
}

/** "How to read a VIN": tabs over the six parts of the example VIN. */
function initAnatomy() {
  const content = {
    wmi: ['Positions 1–3 · World Manufacturer Identifier', 'Who built it, and where', 'The first character is the country — 1, 4 and 5 are the United States — and the next two identify the manufacturer. <b>1HG</b> is Honda, built in the USA.', 'Honda · United States'],
    vds: ['Positions 4–8 · Vehicle Descriptor Section', 'What kind of vehicle it is', 'Five characters the manufacturer uses for the model line, body style, engine and restraint systems. <b>CM826</b> describes an Accord coupe with the 3.0-litre V6.', 'Accord EX-V6 · Coupe · 3.0L V6'],
    check: ['Position 9 · Check digit', 'The built-in typo detector', 'A digit (or X) calculated from the other sixteen characters. If any one of them is mistyped, the sum no longer works — which is how we can flag a bad VIN before searching.', 'Calculated: 3 ✓'],
    year: ['Position 10 · Model year', 'The model year, as one character', 'Letters and numbers cycle through the years: <b>Y</b> was 2000, <b>1</b> to <b>9</b> covered 2001–2009, and <b>A</b> started again in 2010. Here, <b>3</b> means 2003.', 'Model year 2003'],
    plant: ['Position 11 · Assembly plant', 'The factory that built it', 'Each manufacturer assigns its own plant codes. For Honda, <b>A</b> is the Marysville Auto Plant in Ohio.', 'Marysville, Ohio'],
    serial: ['Positions 12–17 · Production sequence', 'This vehicle, and only this one', 'The serial number the factory gave this car as it came down the line. It’s what makes the full VIN unique.', 'Unit no. 004352'],
  };
  const tabs = $$('.anatomy-seg');
  const panel = $('#anatomy-panel');
  if (!tabs.length || !panel) return;
  const select = (tab, focus) => {
    const [kicker, title, text, value] = content[tab.dataset.seg];
    tabs.forEach((t) => { const on = t === tab; t.classList.toggle('is-active', on); t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    $('#anatomy-kicker').textContent = kicker;
    $('#anatomy-title').textContent = title;
    $('#anatomy-text').innerHTML = text; // static copy defined above
    $('#anatomy-value').textContent = value;
    panel.setAttribute('aria-labelledby', tab.id);
    panel.style.setProperty('--seg', getComputedStyle(tab).getPropertyValue('--seg'));
    panel.classList.remove('is-swapping');
    void panel.offsetWidth;
    panel.classList.add('is-swapping');
    if (focus) tab.focus();
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('mouseenter', () => { if (window.matchMedia('(hover: hover)').matches) select(tab); });
    tab.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      select(tabs[(index + step + tabs.length) % tabs.length], true);
    });
  });
}

function init() {
  $('#year').textContent = new Date().getFullYear();
  initUpsells();
  initSearch();
  initReportNav();
  initAnatomy();
}

init();
