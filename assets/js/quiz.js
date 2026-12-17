/**
 * The two monetization slots on the report:
 *   1. the paid history-report banner (affiliate link), and
 *   2. the auto insurance comparison block with its quick option cards.
 * Destinations come from CONFIG; this file only wires the behaviour.
 */

import { CONFIG } from './config.js';
import { $, $$, track, barcodeSvg } from './ui.js';

let vehicle = null;
const answers = {};

function fillTemplate(template, v) {
  const values = { vin: v?.vin || '', year: v?.year || '', make: v?.make || '', model: v?.model || '' };
  return template.replace(/\{(vin|year|make|model)\}/g, (m, key) => encodeURIComponent(values[key]));
}

/* ───────────────────────────── Insurance quiz block ─────────────────────────── */

/** The quiz URL with the quick answers, the decoded vehicle and the campaign tags attached. */
export function buildQuizUrl() {
  const quiz = CONFIG.insuranceQuiz;
  if (!quiz.url) return '';
  let url;
  try { url = new URL(quiz.url, window.location.href); } catch { return ''; }
  for (const [key, value] of Object.entries(answers)) url.searchParams.set(key, value);
  if (vehicle && quiz.sendVehicle) {
    if (vehicle.year) url.searchParams.set('vehicleYear', vehicle.year);
    if (vehicle.make) url.searchParams.set('vehicleMake', vehicle.make);
    if (vehicle.model) url.searchParams.set('vehicleModel', vehicle.model);
  }
  if (vehicle && quiz.sendVin) url.searchParams.set('vin', vehicle.vin);
  for (const [key, value] of Object.entries(quiz.params || {})) url.searchParams.set(key, value);
  return url.toString();
}

function refreshQuiz() {
  const cta = $('#quiz-cta');
  if (!cta) return;
  const href = buildQuizUrl();
  cta.href = href || '#';
  if (CONFIG.insuranceQuiz.newTab) { cta.target = '_blank'; cta.rel = 'noopener'; } else { cta.removeAttribute('target'); }

  const groups = $$('#quiz-quick .q-group');
  const answered = groups.filter((group) => answers[group.dataset.question] !== undefined).length;
  const progress = $('#quiz-progress');
  progress.textContent = answered === groups.length ? 'All set — answers saved' : `Optional · ${answered} of ${groups.length}`;
  progress.classList.toggle('is-done', answered === groups.length);
  $('#insurance').classList.toggle('is-ready', answered === groups.length);

  const foot = $('#quiz-foot');
  if (href) {
    const host = new URL(href).hostname.replace(/^www\./, '');
    foot.textContent = `Continues on ${host}. Your ${answered ? 'answers and vehicle details are' : 'vehicle details are'} sent along.`;
  }
}

function initQuiz() {
  $$('#quiz-quick .q-group').forEach((group) => {
    const question = group.dataset.question;
    const tiles = $$('.q-tile', group);
    tiles.forEach((tile) => {
      tile.addEventListener('click', () => {
        const selected = tile.getAttribute('aria-pressed') === 'true';
        tiles.forEach((other) => other.setAttribute('aria-pressed', 'false'));
        if (selected) delete answers[question];
        else { tile.setAttribute('aria-pressed', 'true'); answers[question] = tile.dataset.value; }
        refreshQuiz();
        track('quiz_answer', { question, value: answers[question] ?? null });
      });
    });
  });
  $('#quiz-cta').addEventListener('click', (event) => {
    if (!buildQuizUrl()) { event.preventDefault(); return; }
    track('quiz_start', { ...answers, vehicle: vehicle ? `${vehicle.year} ${vehicle.make} ${vehicle.model}` : null });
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
  vehicle = next;
  const name = [next.year, next.make, next.model].filter(Boolean).join(' ');
  $$('[data-vehicle]').forEach((el) => { el.textContent = name || 'vehicle like this one'; });
  $$('[data-vehicle-your]').forEach((el) => { el.textContent = name ? `your ${name}` : 'your vehicle'; });
  $$('[data-vehicle-short]').forEach((el) => { el.textContent = next.model ? `this ${next.model}` : 'this vehicle'; });
  $$('[data-vin]').forEach((el) => { el.textContent = next.vin; });
  $$('[data-vin-barcode]').forEach((el) => { el.innerHTML = barcodeSvg(next.vin); });
  $$('[data-nhtsa-vin-link]').forEach((el) => { el.href = `https://www.nhtsa.gov/recalls?vin=${encodeURIComponent(next.vin)}`; });
  refreshQuiz();
  refreshHistory();
}
