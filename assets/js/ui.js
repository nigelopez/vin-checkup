/** Small DOM and formatting helpers shared by the page scripts. */

import { code39 } from './vin.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape text for HTML. Everything that comes from NHTSA or the URL goes through this. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

export function icon(name, className = '') {
  return `<svg class="icon${className ? ` ${className}` : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

const numberFormat = new Intl.NumberFormat('en-US');
export const formatNumber = (n) => numberFormat.format(Number(n) || 0);

export const plural = (n, one, many = `${one}s`) => (Number(n) === 1 ? one : many);
export const countOf = (n, one, many) => `${formatNumber(n)} ${plural(n, one, many)}`;

const dateFormats = {
  short: new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }),
  month: new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', timeZone: 'UTC' }),
};

/** "2019-03-06" → "Mar 6, 2019". Parsed as UTC so the day never shifts with the visitor's time zone. */
export function formatDate(iso, style = 'short') {
  if (!iso) return '';
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? '' : dateFormats[style].format(date);
}

const ACRONYMS = /\b(abs|esc|adas|awd|fwd|rwd|4wd|tpms|ev|hev|phev|cvt|led|usa|gvwr|suv|vin|ota|aeb|nhtsa|mph|hp|kw|kwh|dohc|sohc|ohv|edr|lpg|cng|v6|v8|v10|v12|i4|i6|ii|iii|iv)\b/gi;

/** "AIR BAGS" → "Air bags", keeping abbreviations in capitals. */
export function sentenceCase(text) {
  const lower = String(text || '').trim().toLowerCase();
  if (!lower) return '';
  return (lower[0].toUpperCase() + lower.slice(1)).replace(ACRONYMS, (m) => m.toUpperCase());
}

/**
 * NHTSA writes recall and complaint narratives in capitals for older records.
 * Lower them to sentence case so long text is readable; mixed-case text is left alone.
 */
export function readable(text) {
  const value = String(text || '').trim();
  if (!value) return '';
  const letters = value.replace(/[^A-Za-z]/g, '');
  const upper = letters.replace(/[^A-Z]/g, '').length;
  if (letters.length < 12 || upper / letters.length < 0.8) return value;
  return value.toLowerCase()
    .replace(/(^\s*|[.!?]\s+)([a-z])/g, (m, lead, ch) => lead + ch.toUpperCase())
    .replace(/\bi\b/g, 'I')
    .replace(ACRONYMS, (m) => m.toUpperCase());
}

let toastTimer;
export function toast(message) {
  const el = $('#toast');
  if (!el) return;
  $('span', el).textContent = message;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 2400);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and insecure contexts
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    area.remove();
    return ok;
  }
}

/**
 * Analytics hook. Pushes to window.dataLayer (Google Tag Manager's queue) and
 * fires a DOM event, so tracking can be attached later without touching the app.
 * Events deliberately never carry the VIN: the page promises not to store it.
 */
export function track(event, detail = {}) {
  try {
    (window.dataLayer = window.dataLayer || []).push({ event: `vin_${event}`, ...detail });
    window.dispatchEvent(new CustomEvent(`vin:${event}`, { detail }));
  } catch { /* tracking must never break the page */ }
}

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function scrollToElement(el, offset = 0) {
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - offset;
  window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

/** The VIN as a Code 39 barcode (the kind on a door-jamb label), scaled to its container. */
export function barcodeSvg(vin) {
  const code = code39(vin);
  if (!code) return '';
  return `<svg class="barcode" viewBox="0 0 ${code.width} 10" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="VIN barcode, Code 39">${code.bars.map((bar) => `<rect x="${bar.x}" width="${bar.width}" height="10"/>`).join('')}</svg>`;
}
