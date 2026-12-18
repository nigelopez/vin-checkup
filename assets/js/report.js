/**
 * Renders the free report. Each function fills one container and can be
 * called again as data arrives: `undefined` data draws the loading skeleton.
 * All NHTSA text is escaped with esc() before it reaches innerHTML.
 */

import { esc, icon, formatNumber, formatDate, countOf, plural, sentenceCase, readable, barcodeSvg } from './ui.js';
import { formatVinForDisplay } from './vin.js';
import { formatPlant, nhtsaLinks, fetchRatingVariant } from './nhtsa.js';
import { buildSpecs, coverFacts, vehicleSubtitle, prettyCaps } from './specs.js';
import { stateNameOf } from './us-states.js';

const RECALLS_FIRST = 4;
const COMPLAINTS_STEP = 6;
const BARS_FIRST = 7;

/** "the 2019 Honda CR-V" → used in running text. */
export const vehicleName = (vehicle) => [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || 'this vehicle';
export const vehicleShort = (vehicle) => (vehicle.model ? `this ${vehicle.model}` : 'this vehicle');

const skeleton = (lines = 3) => `<div class="skeleton" aria-hidden="true">${Array.from({ length: lines }, (_, i) => `<span style="width:${[92, 78, 64, 85, 55][i % 5]}%"></span>`).join('')}</div>`;

const head = ({ id, kicker, kickerIcon, title, count, text, action = '' }) => `
  <header class="r-head">
    <div class="r-head-text">
      <span class="r-kicker">${icon(kickerIcon)}${esc(kicker)}</span>
      <h3 id="${id}">${esc(title)}${count !== undefined ? ` <span class="r-count">${esc(count)}</span>` : ''}</h3>
      ${text ? `<p>${text}</p>` : ''}
    </div>
    ${action}
  </header>`;

/* ───────────────────────────── Loading & failures ───────────────────────────── */

export function renderLoading(cover, vin) {
  cover.innerHTML = `
    <div class="wrap cover-inner cover-inner--loading">
      <div class="cover-main">
        <div class="cover-kicker"><span class="badge badge--dark"><span class="spinner"></span>Checking</span><span class="mono">${esc(formatVinForDisplay(vin))}</span></div>
        <h2 id="report-title" tabindex="-1">Looking up this VIN…</h2>
        <ol class="steps">
          <li class="is-done">${icon('check')}<span>17 characters and check digit verified</span></li>
          <li class="is-active"><span class="spinner"></span><span>Decoding with NHTSA’s vPIC database</span></li>
          <li><i></i><span>Searching safety recalls</span></li>
          <li><i></i><span>Reading owner complaints</span></li>
          <li><i></i><span>Fetching crash-test ratings</span></li>
        </ol>
      </div>
    </div>`;
}

/** The decoder could not be reached, or it does not know the VIN. */
export function renderFailure(cover, { vin, kind, notes = [] }) {
  const unknown = kind === 'unknown';
  cover.innerHTML = `
    <div class="wrap cover-inner cover-inner--failure">
      <div class="cover-main">
        <div class="cover-kicker"><span class="badge badge--dark">${icon(unknown ? 'info' : 'alert')}${unknown ? 'No match' : 'Connection problem'}</span><span class="mono">${esc(formatVinForDisplay(vin))}</span></div>
        <h2 id="report-title" tabindex="-1">${unknown ? 'NHTSA doesn’t recognize this VIN' : 'We couldn’t reach NHTSA just now'}</h2>
        <p class="cover-lede">${unknown
          ? 'The VIN is the right length and its check digit adds up, but NHTSA’s decoder has no vehicle on file for it. That usually means the vehicle wasn’t built for the U.S. market, or one character is wrong in a way the check digit can’t catch.'
          : 'This VIN looks valid, but NHTSA’s decoder didn’t answer. Their service is occasionally slow or briefly offline — it usually works again within a minute.'}</p>
        ${notes.length ? `<ul class="cover-notes">${notes.map((note) => `<li>${icon('info')}<span>${esc(note)}</span></li>`).join('')}</ul>` : ''}
        <div class="cover-actions">
          ${unknown ? '' : `<button class="btn btn--gold" type="button" data-retry>${icon('arrow')}Try again</button>`}
          <button class="btn btn--outline-dark" type="button" data-edit-vin>Edit the VIN</button>
          <a class="btn btn--outline-dark" href="${esc(nhtsaLinks.recallsByVin(vin))}" target="_blank" rel="noopener">Look it up at NHTSA.gov${icon('external')}</a>
        </div>
      </div>
    </div>`;
}

/* ─────────────────────────────────── Cover ──────────────────────────────────── */

export function renderCover(cover, vehicle, { plate = null } = {}) {
  const f = vehicle.fields;
  const subtitle = vehicleSubtitle(vehicle);
  const facts = coverFacts(vehicle);
  const plant = formatPlant(f);
  const maker = prettyCaps(f.Manufacturer || '');
  const today = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date());

  cover.innerHTML = `
    <div class="wrap cover-inner cover-inner--vehicle">
      <div class="cover-main">
        <div class="cover-kicker">
          ${vehicle.status === 'limited'
            ? `<span class="badge badge--warn">${icon('info')}Partly decoded</span>`
            : `<span class="badge badge--good">${icon('check')}VIN decoded</span>`}
          <span>Free VIN report · NHTSA data as of ${esc(today)}</span>
        </div>
        <h2 id="report-title" tabindex="-1"${vehicle.title.length > 22 ? ' class="is-long"' : ''}>${esc(vehicle.title)}</h2>
        ${subtitle.length ? `<p class="cover-sub">${subtitle.map((part) => `<span>${esc(part)}</span>`).join('')}</p>` : ''}
        <div class="cover-vin">
          <span class="cover-vin-label">VIN</span>
          <span class="cover-vin-value mono" translate="no">${esc(formatVinForDisplay(vehicle.vin))}</span>
          <button class="cover-vin-btn" type="button" data-copy-vin aria-label="Copy VIN">${icon('copy')}<span>Copy</span></button>
          <button class="cover-vin-btn" type="button" data-copy-link aria-label="Share a link to this report">${icon('link')}<span>Share</span></button>
          ${barcodeSvg(vehicle.vin)}
        </div>
        ${plant || maker || plate ? `<ul class="cover-meta">
          ${plate ? `<li class="cover-meta-plate">${icon('search')}<span>Found from plate <strong translate="no">${esc(plate.plate)}</strong> · ${esc(stateNameOf(plate.state) || plate.state)}. Check this VIN against the one on the vehicle.</span></li>` : ''}
          ${plant ? `<li>${icon('pin')}<span>Built in <strong>${esc(plant)}</strong></span></li>` : ''}
          ${maker ? `<li>${icon('factory')}<span>${esc(maker)}</span></li>` : ''}
        </ul>` : ''}
      </div>
      ${facts.length ? `<dl class="cover-facts">${facts.map((fact) => `
        <div class="cover-fact">
          <dt><span class="cover-fact-icon">${icon(fact.icon)}</span>${esc(fact.label)}</dt>
          <dd>${esc(fact.value)}</dd>
        </div>`).join('')}</dl>` : ''}
    </div>`;
}

/* ───────────────────────────────── Section nav ──────────────────────────────── */

export function renderNav(nav, counts = {}) {
  const items = [
    ['r-glance', 'Overview'],
    ['r-specs', 'Specs'],
    ['r-recalls', 'Recalls', counts.recalls],
    ['r-complaints', 'Complaints', counts.complaints],
    ['r-ratings', 'Crash tests'],
    ['history', 'Full history', undefined, 'lock'],
    ['insurance', 'Insurance', undefined, 'shield-check'],
  ];
  const active = nav.querySelector('a.is-active')?.getAttribute('href');
  const scrolled = nav.querySelector('ul')?.scrollLeft || 0;
  nav.innerHTML = `<div class="wrap"><ul>${items.map(([id, label, count, ico]) => `
    <li><a href="#${id}"${active === `#${id}` ? ' class="is-active"' : ''}>${ico ? icon(ico) : ''}${esc(label)}${count !== undefined && count !== null ? `<b>${esc(formatNumber(count))}</b>` : ''}</a></li>`).join('')}</ul></div>`;
  if (scrolled) nav.querySelector('ul').scrollLeft = scrolled;
}

/* ───────────────────────────────── At a glance ──────────────────────────────── */

const starRow = (value, className = '') => {
  const n = value || 0;
  return `<span class="stars ${className}" role="img" aria-label="${value ? `${n} out of 5 stars` : 'Not rated'}">${Array.from({ length: 5 }, (_, i) => `<svg class="icon icon--fill${i < n ? ' is-on' : ''}" aria-hidden="true"><use href="#i-star"/></svg>`).join('')}</span>`;
};

function tile({ href, tone, ico, label, value, note, status, statusIcon, loading }) {
  if (loading) {
    return `<div class="glance-tile is-loading"><span class="glance-top"><span class="glance-icon">${icon(ico)}</span><span class="glance-label">${esc(label)}</span></span>${skeleton(2)}</div>`;
  }
  return `
    <a class="glance-tile is-${tone}" href="${href}">
      <span class="glance-top"><span class="glance-icon">${icon(ico)}</span><span class="glance-label">${esc(label)}</span></span>
      <strong class="glance-value">${value}</strong>
      <span class="glance-note">${esc(note)}</span>
      <span class="glance-status">${icon(statusIcon)}${esc(status)}</span>
    </a>`;
}

export function renderGlance(el, vehicle, { recalls, complaints, ratings } = {}) {
  const tiles = [];

  if (!recalls) tiles.push(tile({ ico: 'alert', label: 'Safety recalls', loading: true }));
  else if (recalls.status === 'unavailable') tiles.push(tile({ href: '#r-recalls', tone: 'muted', ico: 'alert', label: 'Safety recalls', value: '—', note: recalls.reason === 'vehicle' ? 'Needs a make and model' : 'Couldn’t be loaded', status: 'Check at NHTSA', statusIcon: 'external' }));
  else {
    const n = recalls.items.length;
    const urgent = recalls.items.some((r) => r.doNotDrive || r.parkOutside);
    tiles.push(tile({
      href: '#r-recalls', tone: n === 0 ? 'good' : urgent ? 'bad' : 'warn', ico: 'alert', label: 'Safety recalls',
      value: formatNumber(n), note: n === 0 ? 'None for this model year' : 'for this model year',
      status: n === 0 ? 'Nothing found' : urgent ? 'Includes an urgent warning' : 'Confirm they were repaired',
      statusIcon: n === 0 ? 'check-circle' : 'alert',
    }));
  }

  if (!complaints) tiles.push(tile({ ico: 'message', label: 'Complaints', loading: true }));
  else if (complaints.status === 'unavailable') tiles.push(tile({ href: '#r-complaints', tone: 'muted', ico: 'message', label: 'Complaints', value: '—', note: complaints.reason === 'vehicle' ? 'Needs a make and model' : 'Couldn’t be loaded', status: complaints.reason === 'vehicle' ? 'Not searched' : 'Try again later', statusIcon: 'info' }));
  else {
    const s = complaints.stats;
    const serious = [s.crashes && countOf(s.crashes, 'crash', 'crashes'), s.fires && countOf(s.fires, 'fire')].filter(Boolean).join(' · ');
    tiles.push(tile({
      href: '#r-complaints', tone: s.total === 0 ? 'good' : 'info', ico: 'message', label: 'Complaints',
      value: formatNumber(s.total), note: s.total === 0 ? 'None filed by owners' : 'filed by owners',
      status: s.total === 0 ? 'Nothing found' : serious || 'No crashes or fires reported',
      statusIcon: s.total === 0 ? 'check-circle' : serious ? 'impact' : 'check-circle',
    }));
  }

  if (!ratings) tiles.push(tile({ ico: 'star', label: 'Crash rating', loading: true }));
  else if (ratings.status === 'ok' && ratings.rating) {
    const r = ratings.rating;
    const best = r.overall ?? r.frontal ?? r.frontalDriver ?? r.side ?? r.sideDriver ?? r.rollover;
    const grade = best >= 5 ? 'Top government rating' : best === 4 ? 'Above-average protection' : best === 3 ? 'Average protection' : 'Below-average protection';
    const which = r.overall ? 'NHTSA overall score' : r.frontal || r.frontalDriver ? 'NHTSA frontal crash' : r.side || r.sideDriver ? 'NHTSA side crash' : 'NHTSA rollover';
    tiles.push(tile({
      href: '#r-ratings', tone: best >= 4 ? 'good' : best === 3 ? 'warn' : 'bad', ico: 'star', label: 'Crash rating',
      value: `${best}<small>/5</small>`, note: which,
      status: r.overall ? grade : 'No overall score on file',
      statusIcon: best >= 4 ? 'shield-check' : 'info',
    }));
  } else {
    tiles.push(tile({ href: '#r-ratings', tone: 'muted', ico: 'star', label: 'Crash rating', value: '—', note: ratings.status !== 'unavailable' ? 'Not tested by NHTSA' : ratings.reason === 'vehicle' ? 'Needs a make and model' : 'Couldn’t be loaded', status: ratings.status !== 'unavailable' ? 'No rating on file' : ratings.reason === 'vehicle' ? 'Not searched' : 'Try again later', statusIcon: 'info' }));
  }

  tiles.push(tile({
    href: '#r-specs', tone: vehicle.clean ? 'good' : 'warn', ico: 'shield-check', label: 'VIN check',
    value: 'Valid', note: 'Check digit matches', status: vehicle.clean ? 'Decoded clean' : vehicle.status === 'limited' ? 'Only partly decoded' : 'Decoded with notes', statusIcon: vehicle.clean ? 'check-circle' : 'info',
  }));

  el.innerHTML = `<div class="glance">${tiles.join('')}</div>`;
}

/* ──────────────────────────────── Specifications ────────────────────────────── */

export function renderSpecs(el, vehicle) {
  const specs = buildSpecs(vehicle);
  const standard = specs.features.filter((f) => f.status === 'standard').length;
  const optional = specs.features.filter((f) => f.status === 'optional').length;
  const featureIcon = { standard: 'check', optional: 'info', none: 'x', value: 'check' };

  const notes = vehicle.notes.length ? `
    <div class="callout callout--warn">${icon('info')}<div><strong>NHTSA decoded this VIN with ${plural(vehicle.notes.length, 'a note', 'notes')}</strong><ul>${vehicle.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div></div>` : '';

  const cards = specs.groups.map((group) => `
    <article class="spec-card" data-group="${esc(group.key)}">
      <header><span class="spec-icon">${icon(group.icon)}</span><h4>${esc(group.title)}</h4></header>
      <dl>${group.rows.map((row) => `<div><dt>${esc(row.label)}</dt><dd${row.mono ? ' class="mono"' : ''}>${esc(row.value)}</dd></div>`).join('')}</dl>
    </article>`);

  if (specs.features.length) {
    cards.push(`
    <article class="spec-card spec-card--features" data-group="features">
      <header><span class="spec-icon">${icon('sparkle')}</span><h4>Safety &amp; driver assistance</h4><span class="spec-tally">${[standard && `${standard} standard`, optional && `${optional} optional`].filter(Boolean).join(' · ')}</span></header>
      <ul class="features">${specs.features.map((feature) => `
        <li class="feature is-${feature.status}">${icon(featureIcon[feature.status])}<span>${esc(feature.label)}</span><em>${esc(feature.text)}</em></li>`).join('')}</ul>
      ${specs.featureNote ? `<p class="spec-note">${icon('info')}<span>${esc(specs.featureNote)}</span></p>` : ''}
    </article>`);
  }

  const other = specs.other.length ? `
    <details class="spec-more">
      <summary>${icon('chevron')}<span>${specs.other.length} more decoded ${plural(specs.other.length, 'field')}</span></summary>
      <dl>${specs.other.map((row) => `<div><dt>${esc(row.label)}</dt><dd>${esc(row.value)}</dd></div>`).join('')}</dl>
    </details>` : '';

  el.innerHTML = `
    ${head({
      id: 'r-specs-h', kicker: 'NHTSA vPIC decoder', kickerIcon: 'layers', title: 'Vehicle specifications',
      text: `${formatNumber(specs.count)} data points decoded from the VIN itself, as the manufacturer filed them with NHTSA. Blank fields mean NHTSA has no data — not that a feature is missing.`,
    })}
    ${notes}
    ${cards.length ? `<div class="spec-grid">${cards.join('')}</div>` : `<div class="empty">${icon('info')}<div><strong>No specifications on file</strong><p>NHTSA has no detailed data for this VIN pattern.</p></div></div>`}
    ${other}`;
}

/* ─────────────────────────────────── Recalls ────────────────────────────────── */

const campaignLabel = (id) => (/^\d{2}[A-Z]\d{6}$/.test(id) ? `${id.slice(0, 3)}-${id.slice(3, 6)}` : id);

function recallCard(recall, hiddenByDefault) {
  const [area, ...rest] = recall.component;
  const flags = [
    recall.doNotDrive && `<span class="badge badge--danger">${icon('ban')}Do not drive</span>`,
    recall.parkOutside && `<span class="badge badge--danger">${icon('flame')}Park outside</span>`,
    recall.overTheAir && `<span class="badge badge--blue">${icon('wifi')}Over-the-air fix</span>`,
  ].filter(Boolean).join('');
  const block = (title, text) => (text ? `<div class="recall-block"><h5>${title}</h5><p>${esc(readable(text))}</p></div>` : '');
  return `
    <li${hiddenByDefault ? ' hidden data-extra' : ''}>
      <details class="recall${recall.doNotDrive || recall.parkOutside ? ' is-urgent' : ''}">
        <summary>
          <span class="recall-date">${esc(formatDate(recall.date) || 'Date unknown')}</span>
          <span class="recall-main">
            <span class="recall-title">${esc(sentenceCase(area) || 'Safety recall')}</span>
            ${rest.length ? `<span class="recall-sub">${rest.map((part) => esc(sentenceCase(part))).join(' › ')}</span>` : ''}
            ${flags ? `<span class="recall-flags">${flags}</span>` : ''}
            <span class="recall-excerpt">${esc(readable(recall.summary))}</span>
          </span>
          <span class="recall-id mono" title="NHTSA campaign number">${esc(campaignLabel(recall.campaign))}</span>
          ${icon('chevron')}
        </summary>
        <div class="recall-body">
          ${block('What’s wrong', recall.summary)}
          ${block('The risk', recall.consequence)}
          ${block('The fix', recall.remedy)}
          <p class="recall-meta">NHTSA campaign <span class="mono">${esc(recall.campaign)}</span>${recall.manufacturer ? ` · ${esc(recall.manufacturer)}` : ''}</p>
        </div>
      </details>
    </li>`;
}

export function renderRecalls(el, vehicle, result) {
  const name = vehicleName(vehicle);
  const vinLink = `<a class="btn btn--secondary btn--sm" href="${esc(nhtsaLinks.recallsByVin(vehicle.vin))}" target="_blank" rel="noopener">Check this VIN at NHTSA${icon('external')}</a>`;

  if (!result) {
    el.innerHTML = `${head({ id: 'r-recalls-h', kicker: 'NHTSA recalls database', kickerIcon: 'alert', title: 'Safety recalls', text: `Searching recall campaigns for the ${esc(name)}…` })}<div class="card card--pad">${skeleton(4)}</div>`;
    return;
  }

  if (result.status === 'unavailable') {
    el.innerHTML = `${head({ id: 'r-recalls-h', kicker: 'NHTSA recalls database', kickerIcon: 'alert', title: 'Safety recalls' })}
      <div class="empty empty--warn">${icon('info')}<div><strong>${result.reason === 'vehicle' ? 'Recalls need a year, make and model' : 'Recalls couldn’t be loaded'}</strong>
      <p>${result.reason === 'vehicle' ? 'NHTSA couldn’t decode enough of this VIN to search its recall database by model.' : 'NHTSA’s recall service didn’t respond.'} You can still check this exact VIN on NHTSA’s own site.</p>${vinLink}</div></div>`;
    return;
  }

  const items = result.items;
  if (!items.length) {
    el.innerHTML = `${head({ id: 'r-recalls-h', kicker: 'NHTSA recalls database', kickerIcon: 'alert', title: 'Safety recalls', count: '0' })}
      <div class="empty empty--good">${icon('check-circle')}<div><strong>No recalls found for the ${esc(name)}</strong>
      <p>NHTSA’s database returned no recall campaigns for this model year. New recalls can be issued at any time, so it’s worth confirming this exact VIN at the source.</p>${vinLink}</div></div>`;
    return;
  }

  const urgent = items.filter((r) => r.doNotDrive || r.parkOutside).length;
  const latest = items.map((r) => r.date).filter(Boolean).sort().pop();
  el.innerHTML = `
    ${head({
      id: 'r-recalls-h', kicker: 'NHTSA recalls database', kickerIcon: 'alert', title: 'Safety recalls', count: formatNumber(items.length),
      text: `NHTSA has issued ${countOf(items.length, 'recall')} covering the ${esc(name)}${latest ? `, most recently in ${esc(formatDate(latest, 'month'))}` : ''}.`,
    })}
    <div class="callout${urgent ? ' callout--danger' : ''}">
      ${icon(urgent ? 'alert' : 'info')}
      <div>
        <strong>${urgent ? `${countOf(urgent, 'recall')} here ${urgent === 1 ? 'carries' : 'carry'} a “do not drive” or “park outside” warning` : 'These recalls apply to the model — not necessarily to this car'}</strong>
        <p>Recall repairs are free at any authorized dealer, and many of these may already have been done on this vehicle. NHTSA’s lookup shows which are still open for this exact VIN.</p>
      </div>
      ${vinLink}
    </div>
    <ol class="recalls">${items.map((recall, index) => recallCard(recall, index >= RECALLS_FIRST)).join('')}</ol>
    ${items.length > RECALLS_FIRST ? `<button class="btn btn--ghost btn--block more-btn" type="button" data-show-all>Show all ${formatNumber(items.length)} recalls${icon('chevron')}</button>` : ''}`;

  el.querySelector('[data-show-all]')?.addEventListener('click', (event) => {
    el.querySelectorAll('[data-extra]').forEach((li) => { li.hidden = false; });
    event.currentTarget.remove();
  });
}

/* ────────────────────────────────── Complaints ──────────────────────────────── */

function complaintCard(c) {
  const tags = [
    c.crash && `<span class="badge badge--danger">${icon('impact')}Crash</span>`,
    c.fire && `<span class="badge badge--danger">${icon('flame')}Fire</span>`,
    c.injuries > 0 && `<span class="badge badge--warn">${icon('person')}${countOf(c.injuries, 'injury', 'injuries')}</span>`,
    c.deaths > 0 && `<span class="badge badge--danger">${icon('person')}${countOf(c.deaths, 'death')}</span>`,
  ].filter(Boolean).join('');
  const text = readable(c.summary) || 'No description was provided with this complaint.';
  return `
    <li>
      <details class="complaint">
        <summary>
          <span class="complaint-top">
            <span class="complaint-date">${esc(formatDate(c.filed) || 'Date unknown')}</span>
            <span class="complaint-areas">${c.components.slice(0, 3).map((name) => `<span>${esc(sentenceCase(name))}</span>`).join('')}</span>
            ${tags}
          </span>
          <span class="complaint-excerpt">${esc(text)}</span>
          ${icon('chevron')}
        </summary>
        <div class="complaint-body">
          <p>${esc(text)}</p>
          <p class="complaint-meta">NHTSA complaint <span class="mono">${esc(c.id ?? '')}</span>${c.incident ? ` · Incident on ${esc(formatDate(c.incident))}` : ''}</p>
        </div>
      </details>
    </li>`;
}

export function renderComplaints(el, vehicle, result) {
  const name = vehicleName(vehicle);
  const kicker = { kicker: 'NHTSA complaints database', kickerIcon: 'message' };

  if (!result) {
    el.innerHTML = `${head({ id: 'r-complaints-h', ...kicker, title: 'Owner complaints', text: `Reading complaints owners of the ${esc(name)} filed with NHTSA. Popular models have thousands, so this can take a few seconds…` })}<div class="card card--pad">${skeleton(5)}</div>`;
    return;
  }
  if (result.status === 'unavailable') {
    el.innerHTML = `${head({ id: 'r-complaints-h', ...kicker, title: 'Owner complaints' })}
      <div class="empty empty--warn">${icon('info')}<div><strong>${result.reason === 'vehicle' ? 'Complaints need a year, make and model' : 'Complaints couldn’t be loaded'}</strong><p>${result.reason === 'vehicle' ? 'NHTSA couldn’t decode enough of this VIN to search complaints by model.' : 'NHTSA’s complaint service didn’t respond. Run the check again in a minute.'}</p></div></div>`;
    return;
  }
  const { items, stats } = result;
  if (!items.length) {
    el.innerHTML = `${head({ id: 'r-complaints-h', ...kicker, title: 'Owner complaints', count: '0' })}
      <div class="empty empty--good">${icon('check-circle')}<div><strong>No complaints found for the ${esc(name)}</strong><p>NHTSA’s database returned no owner complaints for this model year.</p></div></div>`;
    return;
  }

  const max = stats.components[0]?.count || 1;
  const pct = (count) => Math.round((count / stats.total) * 100);
  const statTiles = [
    { key: 'crash', ico: 'impact', label: plural(stats.crashes, 'Crash', 'Crashes'), value: stats.crashes, filter: stats.crashes > 0 },
    { key: 'fire', ico: 'flame', label: plural(stats.fires, 'Fire', 'Fires'), value: stats.fires, filter: stats.fires > 0 },
    { key: 'injury', ico: 'person', label: plural(stats.injuries, 'Injury', 'Injuries'), value: stats.injuries, filter: stats.injuries > 0 },
    { key: 'death', ico: 'person', label: plural(stats.deaths, 'Death', 'Deaths'), value: stats.deaths, filter: stats.deaths > 0 },
  ];

  el.innerHTML = `
    ${head({
      id: 'r-complaints-h', ...kicker, title: 'Owner complaints', count: formatNumber(stats.total),
      text: `Reports owners of the ${esc(name)} have filed with the federal government. They are unverified, first-hand accounts — useful for spotting patterns, not proof of a defect.`,
    })}
    <div class="stat-row" role="group" aria-label="Complaints involving a crash, fire, injury or death">
      ${statTiles.map((s) => `
        <button class="stat${s.value ? '' : ' is-zero'}" type="button" data-flag="${s.key}" aria-pressed="false"${s.filter ? '' : ' disabled'}>
          <span class="stat-icon">${icon(s.ico)}</span>
          <span class="stat-value">${formatNumber(s.value)}</span>
          <span class="stat-label">${esc(s.label)} reported</span>
        </button>`).join('')}
    </div>
    <div class="card chart-card">
      <header class="chart-head">
        <h4>Most-reported problem areas</h4>
        <p>Number of complaints that mention each area — one complaint can name several. Select a bar to read those complaints.</p>
      </header>
      <ul class="bars">
        ${stats.components.map((component, index) => `
          <li${index >= BARS_FIRST ? ' hidden data-extra' : ''}>
            <button class="bar-row" type="button" aria-pressed="false" data-component="${esc(component.name)}" aria-label="${esc(sentenceCase(component.name))}: ${formatNumber(component.count)} complaints, ${pct(component.count)}% of all">
              <span class="bar-label">${esc(sentenceCase(component.name))}</span>
              <span class="bar-plot"><span class="bar-fill" style="width:${Math.max(1.5, (component.count / max) * 100).toFixed(2)}%"></span><span class="bar-value">${formatNumber(component.count)}</span></span>
              <span class="bar-tip" aria-hidden="true"><b>${formatNumber(component.count)}</b> ${plural(component.count, 'complaint')} · ${pct(component.count)}% of all</span>
            </button>
          </li>`).join('')}
      </ul>
      ${stats.components.length > BARS_FIRST ? `<button class="link-btn bars-more" type="button" data-show-bars>Show all ${stats.components.length} areas${icon('chevron')}</button>` : ''}
    </div>
    <div class="complaints-head">
      <h4 id="complaints-list-h">Latest complaints</h4>
      <button class="filter-chip" type="button" data-clear-filter hidden>${icon('x')}<span></span></button>
    </div>
    <ol class="complaints" aria-labelledby="complaints-list-h"></ol>
    <button class="btn btn--ghost btn--block more-btn" type="button" data-more-complaints hidden></button>`;

  /* Interactions: filter by problem area or by flag, and page through the list. */
  const list = el.querySelector('.complaints');
  const more = el.querySelector('[data-more-complaints]');
  const clear = el.querySelector('[data-clear-filter]');
  const heading = el.querySelector('#complaints-list-h');
  const flagTest = { crash: (c) => c.crash, fire: (c) => c.fire, injury: (c) => c.injuries > 0, death: (c) => c.deaths > 0 };
  const flagName = { crash: 'Involving a crash', fire: 'Involving a fire', injury: 'With injuries', death: 'With deaths' };
  let filter = null; // { type: 'component' | 'flag', value }
  let shown = 0;
  let matches = items;

  const draw = (reset) => {
    if (reset) {
      matches = !filter ? items : filter.type === 'component' ? items.filter((c) => c.components.includes(filter.value)) : items.filter(flagTest[filter.value]);
      shown = 0;
      list.innerHTML = '';
    }
    const next = matches.slice(shown, shown + COMPLAINTS_STEP);
    list.insertAdjacentHTML('beforeend', next.map(complaintCard).join(''));
    shown += next.length;
    const left = matches.length - shown;
    more.hidden = left <= 0;
    if (left > 0) more.innerHTML = `Show ${Math.min(left, COMPLAINTS_STEP)} more <span class="more-note">${formatNumber(left)} remaining</span>${icon('chevron')}`;
    heading.textContent = filter ? `${formatNumber(matches.length)} ${plural(matches.length, 'complaint')}` : 'Latest complaints';
    clear.hidden = !filter;
    if (filter) clear.querySelector('span').textContent = filter.type === 'component' ? sentenceCase(filter.value) : flagName[filter.value];
    el.classList.toggle('has-filter', Boolean(filter));
    el.querySelectorAll('.bar-row').forEach((row) => row.setAttribute('aria-pressed', String(filter?.type === 'component' && filter.value === row.dataset.component)));
    el.querySelectorAll('.stat').forEach((stat) => stat.setAttribute('aria-pressed', String(filter?.type === 'flag' && filter.value === stat.dataset.flag)));
  };

  const setFilter = (next) => {
    filter = filter && next && filter.type === next.type && filter.value === next.value ? null : next;
    draw(true);
  };

  el.querySelectorAll('.bar-row').forEach((row) => row.addEventListener('click', () => setFilter({ type: 'component', value: row.dataset.component })));
  el.querySelectorAll('.stat:not([disabled])').forEach((stat) => stat.addEventListener('click', () => setFilter({ type: 'flag', value: stat.dataset.flag })));
  clear.addEventListener('click', () => setFilter(null));
  more.addEventListener('click', () => draw(false));
  el.querySelector('[data-show-bars]')?.addEventListener('click', (event) => {
    el.querySelectorAll('.bars [data-extra]').forEach((li) => { li.hidden = false; });
    event.currentTarget.remove();
  });
  draw(true);
}

/* ─────────────────────────────── Crash-test ratings ─────────────────────────── */

function ratingBody(rating, vehicle) {
  const sub = (pairs) => pairs.filter(([, v]) => v).map(([label, v]) => `${label} ${v}`).join(' · ');
  const rows = [
    { label: 'Frontal crash', value: rating.frontal, detail: sub([['Driver', rating.frontalDriver], ['Passenger', rating.frontalPassenger]]) },
    { label: 'Side crash', value: rating.side, detail: sub([['Driver', rating.sideDriver], ['Passenger', rating.sidePassenger], ['Pole', rating.sidePole]]) },
    { label: 'Rollover', value: rating.rollover, detail: rating.rolloverRisk ? `${(rating.rolloverRisk * 100).toFixed(1)}% rollover risk` : '' },
  ];
  // Pre-2011 tests carry only per-seat stars: fall back to the driver's seat for the row.
  rows[0].value ??= rating.frontalDriver;
  rows[1].value ??= rating.sideDriver;
  const features = [
    ['Electronic stability control', rating.features.stabilityControl],
    ['Forward collision warning', rating.features.forwardCollisionWarning],
    ['Lane-departure warning', rating.features.laneDepartureWarning],
  ].filter(([, value]) => value);

  return `
    <div class="rating-overall">
      <span class="rating-label">Overall safety rating</span>
      ${rating.overall
        ? `<strong class="rating-score">${rating.overall}<small>/5</small></strong>${starRow(rating.overall, 'stars--lg')}`
        : `<strong class="rating-score rating-score--none">No overall score</strong><p class="rating-none">${vehicle.year && vehicle.year < 2011 ? 'NHTSA began publishing one overall score with 2011 models.' : 'NHTSA didn’t run every test needed for an overall score.'}</p>`}
      <p class="rating-variant">Tested: ${esc(variantLabel(rating.description))}</p>
    </div>
    <dl class="rating-rows">
      ${rows.map((row) => `
        <div>
          <dt>${esc(row.label)}${row.detail ? `<small>${esc(row.detail)}</small>` : ''}</dt>
          <dd>${row.value ? `${starRow(row.value)}<b>${row.value}/5</b>` : '<span class="rating-na">Not rated</span>'}</dd>
        </div>`).join('')}
    </dl>
    ${features.length ? `<ul class="rating-features">${features.map(([label, value]) => `<li>${icon(/standard/i.test(value) ? 'check-circle' : 'info')}<span>${esc(label)}</span><em>${esc(value)}</em></li>`).join('')}</ul>` : ''}`;
}

/** NHTSA's shorthand for tested versions, spelled out: "4 DR RWD" → "4-door RWD" (non-breaking hyphen), "PU/CC" → "Crew Cab Pickup". */
function variantLabel(description) {
  return String(description || '')
    .replace(/\b(\d)[ -]DR\b\.?/gi, '$1\u2011door')
    .replace(/\b(\d) HB\b/g, '$1\u2011door Hatchback')
    .replace(/\bw\/SAB\b/gi, 'with side airbags')
    .replace(/\bPU\/CC\b/g, 'Crew Cab Pickup')
    .replace(/\bPU\/EC\b/g, 'Extended Cab Pickup')
    .replace(/\bPU\/RC\b/g, 'Regular Cab Pickup')
    .replace(/\bHB\b/g, 'Hatchback')
    .replace(/\bSW\b/g, 'Wagon');
}

export function renderRatings(el, vehicle, result) {
  const name = vehicleName(vehicle);
  const kicker = { kicker: 'NHTSA 5-Star Safety Ratings', kickerIcon: 'star' };
  if (!result) {
    el.innerHTML = `${head({ id: 'r-ratings-h', ...kicker, title: 'Crash-test ratings', text: 'Looking for government crash tests of this model…' })}<div class="card card--pad">${skeleton(3)}</div>`;
    return;
  }
  if (result.status !== 'ok' || !result.rating) {
    const down = result.status === 'unavailable' && result.reason !== 'vehicle';
    el.innerHTML = `${head({ id: 'r-ratings-h', ...kicker, title: 'Crash-test ratings' })}
      <div class="empty${down ? ' empty--warn' : ''}">${icon('info')}<div><strong>${down ? 'Ratings couldn’t be loaded' : `No crash-test rating for the ${esc(name)}`}</strong>
      <p>${down ? 'NHTSA’s ratings service didn’t respond. Run the check again in a minute.' : 'NHTSA crash-tests a selection of new vehicles each year, mostly high-volume passenger models. No rating doesn’t mean the vehicle is unsafe — only that the government didn’t test this version.'}</p></div></div>`;
    return;
  }

  const variants = result.variants || [];
  el.innerHTML = `
    ${head({
      id: 'r-ratings-h', ...kicker, title: 'Crash-test ratings',
      text: 'Government crash tests of the closest tested version. More stars mean better protection — five is the highest.',
      action: variants.length > 1 ? `
        <label class="variant-pick"><span>Tested version</span>
          <select data-variant>${variants.map((v) => `<option value="${esc(v.id)}"${v.id === result.rating.id ? ' selected' : ''}>${esc(variantLabel(v.description).replace(new RegExp(`^${vehicle.year}\\s+`), ''))}</option>`).join('')}</select>
        </label>` : '',
    })}
    <div class="card rating-card">${ratingBody(result.rating, vehicle)}</div>`;

  const select = el.querySelector('[data-variant]');
  const card = el.querySelector('.rating-card');
  select?.addEventListener('change', async () => {
    card.classList.add('is-busy');
    try {
      const rating = await fetchRatingVariant(select.value);
      if (rating) card.innerHTML = ratingBody(rating, vehicle);
    } catch { /* keep the current card */ }
    card.classList.remove('is-busy');
  });
}

/* ─────────────────────────────────── Footnote ───────────────────────────────── */

export function renderSource(el, vehicle) {
  const when = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
  el.innerHTML = `${icon('info')}<span>Retrieved live from NHTSA on ${esc(when)}. Recalls, complaints and ratings are matched by model year, make and model, so they describe the ${esc(vehicleName(vehicle))} in general rather than this individual vehicle. <a href="${esc(vehicle.source)}" target="_blank" rel="noopener">View the raw NHTSA decode</a>.</span>`;
}
