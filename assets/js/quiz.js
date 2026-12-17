/**
 * The two monetization slots on the report:
 *   1. the paid history-report banner (affiliate link), and
 *   2. the auto insurance comparison block: three head-start tiles and the
 *      button that opens the full quote form (assets/js/quote.js).
 * Destinations come from CONFIG; this file only wires the behaviour.
 */

import { CONFIG } from './config.js';
import { $, $$, track, toast, barcodeSvg } from './ui.js';

let vehicle = null;
/** The head-start answers. The quote form reads this same object and writes back to it. */
const answers = {};
/** How the visitor arrived, kept from the first page view for the partner link's click ID. */
const landingSearch = window.location.search;
let quote = { started: false, finished: false };

function fillTemplate(template, v) {
  const values = { vin: v?.vin || '', year: v?.year || '', make: v?.make || '', model: v?.model || '' };
  return template.replace(/\{(vin|year|make|model)\}/g, (m, key) => encodeURIComponent(values[key]));
}

/* ───────────────────────────── Insurance quiz block ─────────────────────────── */

// The form is only fetched when someone reaches for it.
let quoteModule;
function loadQuote() {
  quoteModule ??= import('./quote.js').catch((error) => { quoteModule = undefined; throw error; });
  return quoteModule;
}

function paintTiles() {
  $$('#quiz-quick .q-group').forEach((group) => {
    $$('.q-tile', group).forEach((tile) => tile.setAttribute('aria-pressed', String(answers[group.dataset.question] === tile.dataset.value)));
  });
}

function refreshQuiz() {
  const groups = $$('#quiz-quick .q-group');
  const answered = groups.filter((group) => answers[group.dataset.question] !== undefined).length;
  const progress = $('#quiz-progress');
  progress.textContent = answered === groups.length ? 'All set — answers saved' : `Optional · ${answered} of ${groups.length}`;
  progress.classList.toggle('is-done', answered === groups.length);
  $('#insurance').classList.toggle('is-ready', answered === groups.length && !quote.finished);

  $('#quiz-cta-label').textContent = quote.finished ? 'See Your Insurance Match' : quote.started ? 'Continue Your Quote' : 'Compare Insurance Quotes';
  const known = vehicle?.year && vehicle?.make && vehicle?.model;
  $('#quiz-foot').textContent = quote.finished
    ? 'Your answers are complete. Open your match whenever you’re ready.'
    : `Opens the quote form on this page.${known ? ' Year, make and model come from your VIN, so we skip those questions.' : ''}${answered ? ` Your ${answered === 1 ? 'answer carries' : `${answered} answers carry`} over.` : ''}`;
}

/** Called by the quote form when one of the head-start answers is changed inside it. */
function setQuickAnswer(key, value) {
  if (value === undefined) delete answers[key]; else answers[key] = value;
  paintTiles();
  refreshQuiz();
}

async function openQuoteForm() {
  const cta = $('#quiz-cta');
  if (cta.getAttribute('aria-busy') === 'true') return;
  cta.setAttribute('aria-busy', 'true');
  try {
    const { openQuote } = await loadQuote();
    await openQuote({
      vehicle, answers, landingSearch,
      onAnswer: setQuickAnswer,
      onState: (state) => { quote = state; refreshQuiz(); },
    });
  } catch {
    toast('Couldn’t open the quote form — check your connection and try again');
  } finally {
    cta.removeAttribute('aria-busy');
  }
}

function initQuiz() {
  $$('#quiz-quick .q-group').forEach((group) => {
    const question = group.dataset.question;
    $$('.q-tile', group).forEach((tile) => {
      tile.addEventListener('click', () => {
        if (answers[question] === tile.dataset.value) delete answers[question]; else answers[question] = tile.dataset.value;
        paintTiles();
        refreshQuiz();
        track('quiz_answer', { question, value: answers[question] ?? null });
        loadQuote().catch(() => { /* retried when the form is opened */ });
      });
    });
  });
  const cta = $('#quiz-cta');
  cta.addEventListener('pointerenter', () => { loadQuote().catch(() => {}); }, { once: true });
  cta.addEventListener('click', () => {
    track('quiz_start', { ...answers, vehicle: vehicle ? [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') : null });
    openQuoteForm();
  });
  refreshQuiz();
}

/* ─────────────────────────────── History report CTA ─────────────────────────── */

function refreshHistory() {
  const cta = $('#history-cta');
  if (!cta) return;
  const { url, label, disclosure } = CONFIG.historyReport;
  $('#history-cta-label').textContent = label;
  $('#history-note').textContent = disclosure;
  const live = Boolean(url);
  $('#history-soon').hidden = live;
  if (live) {
    cta.href = fillTemplate(url, vehicle);
    cta.target = '_blank';
    cta.rel = 'sponsored noopener';
  } else {
    cta.href = '#history';
    cta.removeAttribute('target');
    cta.removeAttribute('rel');
  }
}

function initHistory() {
  $('#history-cta').addEventListener('click', (event) => {
    track('history_cta', { live: Boolean(CONFIG.historyReport.url) });
    if (CONFIG.historyReport.url) return;
    event.preventDefault();
    $('#history-dialog').showModal();
  });
  refreshHistory();
}

/* ──────────────────────────────────── Public ────────────────────────────────── */

export function initUpsells() {
  initQuiz();
  initHistory();
}

/** Point both slots at the vehicle that was just decoded. */
export function setUpsellVehicle(next) {
  const changed = next.vin !== vehicle?.vin;
  vehicle = next;
  const name = [next.year, next.make, next.model].filter(Boolean).join(' ');
  $$('[data-vehicle]').forEach((el) => { el.textContent = name || 'vehicle like this one'; });
  $$('[data-vehicle-your]').forEach((el) => { el.textContent = name ? `your ${name}` : 'your vehicle'; });
  $$('[data-vehicle-short]').forEach((el) => { el.textContent = next.model ? `this ${next.model}` : 'this vehicle'; });
  $$('[data-vin]').forEach((el) => { el.textContent = next.vin; });
  $$('[data-vin-barcode]').forEach((el) => { el.innerHTML = barcodeSvg(next.vin); });
  $$('[data-nhtsa-vin-link]').forEach((el) => { el.href = `https://www.nhtsa.gov/recalls?vin=${encodeURIComponent(next.vin)}`; });
  // A quote already in progress follows the new vehicle.
  if (changed && quoteModule) quoteModule.then((module) => module.setQuoteVehicle(next)).catch(() => {});
  refreshQuiz();
  refreshHistory();
}
