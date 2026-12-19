const $ = (id) => document.getElementById(id);
const escapeText = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const fmt = (x) => Number(x.toFixed(2));
const normal = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const icons = {
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  burst: 'M12 2 15 8 22 7 18 13 21 20 14 18 9 22 8 16 2 13 7 9 6 3 12 6z',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.2',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  filter: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  reset: 'M3 5v5h5M4 9a8.5 8.5 0 1 1 1 9',
  search: 'M17 10A7 7 0 1 1 3 10a7 7 0 1 1 14 0m-2 5 6 6',
  layers: 'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
  down: 'M6 9l6 6 6-6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  close: 'M6 6l12 12M6 18 18 6',
};
const icon = (k) =>
  `<i><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg></i>`;
document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
const { forms, moves } = JSON.parse($('catalog').textContent);
$('boardMega').innerHTML = $('mega').innerHTML;
const types = [...new Set(moves.map((m) => m.type))].sort();
for (const t of types) $('type').add(new Option(cap(t), t));
for (const energy of [...new Set(moves.filter((m) => m.fast).map((m) => m.energy))].sort((a, b) => a - b))
  $('gain').add(new Option('+' + energy, energy));
let fixedRate = baseRate,
  tierRate = baseRate;
let fast = true,
  partner,
  all = [],
  ranked = [],
  shown = [],
  refs = [],
  focused,
  selected = '',
  pins = [],
  pinnedRows = [],
  reference = 'standard';
let sort = 'cycle',
  direction = -1,
  formNames = [],
  timer;

const tier = (m) =>
  `<span class="tier ${m.tier > 0 ? 'up' : m.tier < 0 ? 'down' : ''}">${m.tier > 0 ? '+' : ''}${m.tier}</span>`;
const moveType = (m) => (m.id === 'HIDDEN_POWER_FAST' ? $('type').value || 'varies' : m.type);
const typeChip = (m) =>
  `<span class="type">${moveType(m) === 'varies' ? 'Varies' : `<span class="type-icon type-${moveType(m)}"></span>${cap(moveType(m))}`}</span>`;
function notice(msg) {
  clearTimeout(timer);
  $('status').textContent = msg;
  $('status').hidden = false;
  timer = setTimeout(() => ($('status').hidden = true), 2400);
}
function catalog() {
  const includeUnreleased = $('unreleased').checked;
  const now = Date.now();
  const hasLaunched = (date) => Boolean(date && Date.parse(date) <= now);
  const allowed = forms.map((p) => includeUnreleased || p.released || hasLaunched(p.availableFrom));
  formNames = forms.map((p, i) => (allowed[i] ? normal(p.name) : ''));
  $('pokemon').innerHTML = [...new Set(forms.filter((p, i) => allowed[i]).map((p) => p.name))]
    .sort()
    .map((n) => `<option value="${escapeText(n)}"></option>`)
    .join('');
  const level = +$('mega').value;
  const list = moves
    .filter((m) => !m.plus || level)
    .map((m) => ({
      ...m,
      users: m.users.filter((i) => allowed[i] &&
        (includeUnreleased || !m.availableFrom?.[i] || hasLaunched(m.availableFrom[i]))),
    }))
    .filter((m) => m.users.length)
    .flatMap((m) => moveVariants(m, level));
  all = list.filter((m) => m.fast === fast);
  refs = list.filter((m) => m.fast !== fast).sort((a, b) => a.name.localeCompare(b.name));
  setReference(reference);
}
function setReference(id) {
  const m =
    refs.find((r) => r.id === id) ||
    refs.find((r) => r.plus && r.id.split('-L')[0] === id.split('-L')[0]) ||
    (fast ? refs.find((r) => r.id === 'SHADOW_BALL') : null);
  if (id === 'custom') {
    reference = id;
    $('refName').textContent = 'Custom stats';
  } else {
    reference = m?.id || (id === 'average' ? 'average' : 'standard');
    const preset = m || FAST_PRESETS[reference];
    partner = [preset.dps, preset.rate];
    $('dps').value = +partner[0].toFixed(6);
    $('rate').value = +partner[1].toFixed(6);
    $('refName').textContent = preset.name;
  }
  $('refError').hidden = true;
}
function refList() {
  const q = normal($('findRef').value);
  const presets = fast
    ? refs.filter((m) => m.id === 'SHADOW_BALL')
    : Object.entries(FAST_PRESETS).map(([id, m]) => ({ id, ...m }));
  const choices = [
    ...presets,
    { id: 'custom', name: 'Custom stats' },
    ...refs.filter((m) => m.id !== 'SHADOW_BALL'),
  ];
  $('refOptions').innerHTML =
    choices
      .filter((m) => normal(m.name).includes(q))
      .map(
        (m) =>
          `<button data-ref="${m.id}" class="${m.id === reference ? 'active' : ''}">${m.type ? `<span class="type-icon type-${m.type}"></span>` : ''}${escapeText(m.name)}${!m.type && m.rate ? `<small>${m.dps} / ${m.rate}</small>` : ''}</button>`,
      )
      .join('') || 'No matching moves';
}
function qualityMatch(m) {
  const n = $('threshold').valueAsNumber;
  if (!Number.isFinite(n)) return true;
  switch ($('quality').value) {
    case 'min':
      return m.tier >= n;
    case 'exact':
      return m.tier === n;
    case 'cycle':
      return m.cycle + 1e-10 >= n;
    default:
      return true;
  }
}
function qualityUI() {
  const cycle = $('quality').value === 'cycle';
  $('thresholdLabel').hidden = !$('quality').value;
  $('minLabel').textContent = cycle ? 'Cycle DPS' : 'Tier';
  $('threshold').step = cycle ? 'any' : '0.5';
}
const traceKinds = ['cycle', 'tier', 'vector'];
const traces = new Map();
function traceControls(m) {
  const enabled = traces.get(m.id);
  return `<div class="pinControls" role="group" aria-label="${escapeText(m.name)} overlays">${traceKinds.map((kind, i) => `<label class="${kind === 'tier' ? 'tierLine' : kind}"><input type="checkbox" data-pin="${m.id}" data-kind="${kind}" ${enabled?.has(kind) ? 'checked' : ''}>${['DPS', 'Tier', 'Gradient'][i]}</label>`).join('')}</div>`;
}
function syncTierRate() {
  const follow = $('followRate').checked;
  tierRate = fast ? (follow ? referenceExchangeRate(...partner) : fixedRate) : baseRate;
  $('tierSettings').hidden = !fast;
  $('fixedRate').hidden = follow;
  $('autoRate').hidden = !follow;
  const display = follow ? Number(tierRate.toPrecision(5)) : tierRate;
  const sign = display === tierRate ? '=' : '≈';
  $('rateSign').textContent = sign;
  $('autoRate').textContent = display;
  $('tierNote').textContent = fast
    ? `Half tiers · 12 DPS / 10 EPS is tier 0 · 1 EPS ${sign} ${display} DPS`
    : 'Half tiers · Shadow Ball is tier 0.';
}
function resetTierRate() {
  $('followRate').checked = false;
  $('fixedRate').value = fixedRate = baseRate;
  $('rateError').hidden = true;
}
function update() {
  syncTierRate();
  const type = $('type').value,
    q = normal($('search').value),
    species = normal($('species').value),
    cost = +$(fast ? 'gain' : 'cost').value;
  const exact = species && formNames.includes(species);
  const filtered = all.filter(
    (m) =>
      (!type || (m.id === 'HIDDEN_POWER_FAST' ? !['fairy', 'normal'].includes(type) : m.type === type)) &&
      (!cost || cost === m.energy) &&
      (!species || m.users.some((i) => (exact ? formNames[i] === species : formNames[i].includes(species)))),
  );
  ranked = rankMoves(filtered, ...partner, tierRate);
  shown = ranked.filter(
    (m) => qualityMatch(m) && (!$('only').checked || m.frontier) && normal(m.name).includes(q),
  );
  focused = shown.find((m) => m.id === selected) || shown[0];
  $('count').textContent = shown.length + (shown.length === 1 ? ' move' : ' moves');
  const count = [
    cost,
    species,
    $('quality').value,
    +$('mega').value,
    $('unreleased').checked,
    $('only').checked,
  ].filter(Boolean).length;
  $('badge').textContent = count || '';
  $('summary').textContent = `${shown.length} of ${ranked.length} moves · ${$('refName').textContent}`;
  renderDetails();
  renderPins();
  renderTable();
  draw();
}
function selectMove(id) {
  selected = id;
  focused = shown.find((m) => m.id === id);
  if (!$('tierBoard').hidden) {
    document.querySelector('#tierRows [aria-pressed=true]')?.setAttribute('aria-pressed', false);
    document
      .querySelector('#tierRows [data-move="' + CSS.escape(id) + '"]')
      ?.setAttribute('aria-pressed', true);
  }
  document.querySelector('#rows .selected')?.classList.remove('selected');
  $(`row-${id}`)?.classList.add('selected');
  renderDetails();
  draw();
}
function renderDetails() {
  const m = focused;
  if (!m) {
    $('details').innerHTML =
      '<h2>No matching moves</h2><p>Try another type or Pokémon.</p><button id="clear">Clear filters</button>';
    return;
  }
  const same = shown.filter((v) => v.dps === m.dps && v.rate === m.rate && v !== m);
  const metric = (label, value) => `<div><span>${label}</span><b>${value}</b></div>`;
  $('details').innerHTML =
    `<div class="between"><span class="kicker">Selected move</span><span class="rank">Rank #${m.rank}</span></div>
      <div class="between"><div class="move">${escapeText(m.name)}</div>${typeChip(m)}</div>
      ${same.length ? `<div class="group"><small>Same point</small>${same.map((v) => `<button data-other="${v.id}">${escapeText(v.name)}</button>`).join('')}</div>` : ''}
      <div class="metrics">${metric('Power', m.power)}${metric('Time', m.time + 's')}${metric('Energy', (fast ? '+' : '−') + m.energy)}${metric('DPS', fmt(m.dps))}${metric(fast ? 'EPS' : 'DPE', fmt(m.rate))}</div>
      <div class="score"><div><small>Cycle DPS</small><strong>${m.cycle.toFixed(2)}</strong></div><div><small>Relative tier</small>${tier(m)}</div></div>
      ${m.penalty ? '<small class="oneNote">One bar · −10 power for tier scoring only</small>' : ''}
      <button id="compare">${pins.includes(m.id) ? icon('minus') + 'Remove from comparison' : icon('plus') + 'Add to comparison'}</button>`;
}
function renderPins() {
  const list = rankMoves(
    all.filter((m) => pins.includes(m.id)),
    ...partner,
    tierRate,
  );
  pinnedRows = list;
  pins = list.map((m) => m.id);
  for (const id of traces.keys()) if (!pins.includes(id)) traces.delete(id);
  $('comparison').hidden = !list.length;
  $('comparison').innerHTML =
    `<div class="between"><h2>Comparison · ${list.length}/4</h2><button class="quiet" id="clearPins">Clear all</button></div><div class="pins">${list
      .map(
        (m) => `<div class="pin">
      <div class="between"><b>${escapeText(m.name)}</b><button class="icon" data-remove="${m.id}" aria-label="Remove ${escapeText(m.name)}">${icon('close')}</button></div>
      <p>${fmt(m.dps)} DPS · ${fmt(m.rate)} ${fast ? 'EPS' : 'DPE'} · ${m.energy} energy</p><div class="between"><strong>${m.cycle.toFixed(2)} Cycle DPS</strong>${tier(m)}</div>${traceControls(m)}</div>`,
      )
      .join('')}</div>`;
}
const mobile = matchMedia('(max-width:600px)');
mobile.addEventListener('change', renderTable);
function showTiers(enabled) {
  $('tierBoard').hidden = !enabled;
  $('rankBoard').hidden = enabled;
  $('tierTab').setAttribute('aria-pressed', enabled);
  $('rankingTab').setAttribute('aria-pressed', !enabled);
  renderTable();
}
function renderTiers() {
  $('boardMegaLabel').hidden = fast;
  $('boardMega').value = $('mega').value;
  const groups = groupTiers(shown);
  $('tierRows').innerHTML =
    groups
      .map(({ tier: t, rows }) => {
        const hue = t === 0 ? 210 : t > 0 ? 163 : 18;
        const shade = 96 - Math.min(Math.abs(t), 8) * 2.8;
        const chips = rows
          .map((m) => {
            const type = moveType(m);
            const icon = type === 'varies' ? '' : `<span class="type-icon type-${type}"></span>`;
            return `<button data-move="${m.id}" class="${m.plus ? 'megaMove' : ''}" aria-pressed="${focused === m}" title="${escapeText(m.name)} · ${cap(type)} · ${m.energy} energy · ${m.cycle.toFixed(2)} cycle DPS">${icon}${escapeText(m.name)}</button>`;
          })
          .join('');
        return `<tr><th scope="row" style="--tierShade:hsl(${hue} 72% ${shade}%)">${t > 0 ? '+' : ''}${t}<small>${rows.length} move${rows.length === 1 ? '' : 's'}</small></th><td><div>${chips}</div></td></tr>`;
      })
      .join('') || '<tr><td colspan="2">No matching moves</td></tr>';
}
function renderTable() {
  if (!$('tierBoard').hidden) {
    renderTiers();
    return;
  }
  const wide = {
    rank: 'Rank',
    name: 'Move',
    type: 'Type',
    power: 'Power',
    time: 'Time',
    energy: fast ? 'Energy gain' : 'Energy cost',
    dps: 'DPS',
    rate: fast ? 'EPS' : 'DPE',
    cycle: 'Cycle DPS',
    tier: 'Tier',
  };
  const cols = mobile.matches
    ? { rank: wide.rank, name: wide.name, cycle: wide.cycle, tier: wide.tier, ...wide }
    : wide;
  $('head').innerHTML =
    '<tr>' +
    Object.entries(cols)
      .map(
        ([k, v]) =>
          `<th scope="col" ${sort === k ? `aria-sort="${direction > 0 ? 'ascending' : 'descending'}"` : ''}><button data-sort="${k}">${v} ${sort === k ? (direction > 0 ? '↑' : '↓') : ''}</button></th>`,
      )
      .join('') +
    '</tr>';
  const val = (m) => (sort === 'type' ? moveType(m) : m[sort]);
  const rows = [...shown].sort(
    (m, n) => direction * (typeof val(m) === 'string' ? val(m).localeCompare(val(n)) : val(m) - val(n)),
  );
  $('rows').innerHTML =
    rows
      .map((m) => {
        const cells = {
          rank: m.rank,
          name: `<button>${escapeText(m.name)}</button>`,
          type: typeChip(m),
          power: m.power,
          time: m.time.toFixed(1) + 's',
          energy: m.energy,
          dps: m.dps.toFixed(2),
          rate: m.rate.toFixed(2),
          cycle: m.cycle.toFixed(2),
          tier: tier(m),
        };
        const content = Object.keys(cols)
          .map((k) => `<td data-key="${k}">${cells[k]}</td>`)
          .join('');
        return `<tr id="row-${m.id}" data-id="${m.id}" class="${m === focused ? 'selected' : ''}">${content}</tr>`;
      })
      .join('') || '<tr><td colspan="10">No matching moves</td></tr>';
}
function changeMode(next) {
  fast = next;
  $('fast').setAttribute('aria-pressed', fast);
  $('charged').setAttribute('aria-pressed', !fast);
  $('mapTitle').textContent = fast ? 'Fast move map' : 'Charged move map';
  $('referenceTitle').textContent = fast ? 'Reference charged move' : 'Reference fast move';
  $('rateLabel').textContent = fast ? 'DPE' : 'EPS';
  $('costLabel').hidden = fast;
  $('gainLabel').hidden = !fast;
  qualityUI();
  $('dps').min = fast ? '0.001' : '0';
  $('rate').min = '0.001';
  selected = '';
  pins = [];
  traces.clear();
  sort = 'cycle';
  direction = -1;
  reference = 'standard';
  $('search').value = '';
  resetZoom();
  catalog();
  update();
}
function clearFilters() {
  for (const id of ['type', 'search', 'species', 'cost', 'gain', 'quality']) $(id).value = '';
  $('threshold').value = '0';
  qualityUI();
  $('mega').value = '0';
  $('unreleased').checked = $('only').checked = false;
}
function toggle(btn, id, open) {
  $(btn).setAttribute('aria-expanded', open);
  $(id).hidden = !open;
}
function wire() {
  $('fast').onclick = () => {
    if (!fast) changeMode(true);
  };
  $('charged').onclick = () => {
    if (fast) changeMode(false);
  };
  $('reset').onclick = () => {
    clearFilters();
    resetTierRate();
    for (const id of ['names', 'lines', 'frontier', 'autoScale', 'tiers', 'track', 'vector'])
      $(id).checked = $(id).defaultChecked;
    $('field').value = 'cycle';
    $('cycleLevels').value = $('tierLevels').value = '';
    toggle('editLevels', 'levelOptions', false);
    changeMode(fast);
  };
  $('filters').onclick = () => toggle('filters', 'options', $('options').hidden);
  $('display').onclick = () => toggle('display', 'layers', $('layers').hidden);
  $('ref').onclick = () => {
    toggle('ref', 'refMenu', $('refMenu').hidden);
    if (!$('refMenu').hidden) {
      $('findRef').value = '';
      refList();
      $('findRef').focus();
    }
  };
  $('findRef').oninput = refList;
  $('findRef').onkeydown = (e) => {
    if (e.key === 'Enter') $('refOptions').querySelector('button')?.click();
  };
  $('refOptions').onclick = (e) => {
    const id = e.target.closest('button')?.dataset.ref;
    if (!id) return;
    setReference(id);
    toggle('ref', 'refMenu', false);
    update();
    if (id === 'custom') $('dps').select();
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.picker')) toggle('ref', 'refMenu', false);
    if (!e.target.closest('.tools')) toggle('display', 'layers', false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      toggle('ref', 'refMenu', false);
      toggle('display', 'layers', false);
    }
  });
  $('fixedRate').oninput = () => {
    const input = $('fixedRate');
    const valid = Number.isFinite(input.valueAsNumber) && input.validity.valid;
    $('rateError').hidden = valid;
    if (!valid) return;
    fixedRate = input.valueAsNumber;
    update();
  };
  $('fixedRate').onblur = () => {
    $('fixedRate').value = fixedRate;
    $('rateError').hidden = true;
  };
  $('followRate').onchange = update;
  $('resetRate').onclick = () => {
    resetTierRate();
    update();
  };
  for (const id of ['dps', 'rate'])
    $(id).oninput = () => {
      const inputs = [$('dps'), $('rate')];
      if (inputs.some((el) => el.value === '' || !el.validity.valid)) {
        $('refError').hidden = false;
        return;
      }
      partner = inputs.map((el) => +el.value);
      setReference('custom');
      update();
    };
  for (const id of ['search', 'species', 'type', 'cost', 'gain', 'threshold', 'only'])
    $(id).oninput = () => {
      resetZoom();
      update();
    };
  for (const id of ['unreleased', 'mega'])
    $(id).onchange = () => {
      catalog();
      update();
    };
  $('quality').onchange = () => {
    qualityUI();
    $('threshold').value = $('quality').value === 'cycle' ? '20' : '0';
    resetZoom();
    update();
  };
  $('editLevels').onclick = () => toggle('editLevels', 'levelOptions', $('levelOptions').hidden);
  $('clearLevels').onclick = () => {
    $('cycleLevels').value = $('tierLevels').value = '';
    draw();
  };
  for (const id of ['cycleLevels', 'tierLevels']) $(id).oninput = draw;
  for (const id of ['frontier', 'autoScale', 'tiers', 'names', 'lines', 'field', 'track', 'vector'])
    $(id).onchange = draw;
  $('head').onclick = (e) => {
    const k = e.target.closest('button')?.dataset.sort;
    if (!k) return;
    direction = k === sort ? -direction : ['rank', 'name', 'type', 'time'].includes(k) ? 1 : -1;
    sort = k;
    renderTable();
  };
  $('tierTab').onclick = () => showTiers(true);
  $('rankingTab').onclick = () => showTiers(false);
  $('boardMega').onchange = () => {
    $('mega').value = $('boardMega').value;
    catalog();
    update();
  };
  $('tierRows').onclick = (e) => {
    const id = e.target.closest('[data-move]')?.dataset.move;
    if (id) {
      resetZoom();
      selectMove(id);
      $('plot').scrollIntoView({ block: 'center' });
    }
  };
  $('rows').onclick = (e) => {
    const id = e.target.closest('tr')?.dataset.id;
    if (id) {
      resetZoom();
      selectMove(id);
      $('plot').scrollIntoView({ block: 'center' });
    }
  };
  $('details').onclick = (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.other) selectMove(btn.dataset.other);
    if (btn.id === 'clear') {
      clearFilters();
      resetZoom();
      catalog();
      update();
    }
    if (btn.id === 'compare') {
      if (pins.includes(focused.id)) pins = pins.filter((id) => id !== focused.id);
      else if (pins.length < 4) pins.push(focused.id);
      else return notice('Remove a move to compare another.');
      renderPins();
      renderDetails();
      draw();
    }
  };
  $('comparison').onchange = (e) => {
    const { pin, kind } = e.target.dataset;
    if (!pin) return;
    const checked = traces.get(pin) || new Set();
    if (e.target.checked) checked.add(kind);
    else checked.delete(kind);
    traces.set(pin, checked);
    draw();
  };
  $('comparison').onclick = (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    pins = btn.id === 'clearPins' ? [] : pins.filter((id) => id !== btn.dataset.remove);
    renderPins();
    renderDetails();
    draw();
  };
  const guide = $('guide');
  $('closeGuide').onclick = () => guide.close();
  for (const id of ['help', 'refHelp', 'method']) {
    $(id).onclick = () => {
      guide.showModal();
      guide.scrollTop = 0;
    };
  }
  $('share').onclick = copyView;
  wirePlot();
}
const viewOptions = [
  'type',
  'species',
  'quality',
  'threshold',
  'gain',
  'field',
  'track',
  'vector',
  'cycleLevels',
  'tierLevels',
  'search',
  'cost',
  'mega',
  'unreleased',
  'only',
  'names',
  'lines',
  'frontier',
  'tiers',
  'autoScale',
  'followRate',
];
async function copyView() {
  const p = new URLSearchParams({ mode: fast ? 'fast' : 'charged', ref: reference });
  if (!$('tierBoard').hidden) p.set('table', 'tiers');
  if (fixedRate !== baseRate) p.set('fixedRate', fixedRate);
  if (reference === 'custom') p.set('stats', partner.join(','));
  if (focused) p.set('move', focused.id);
  if (pins.length) p.set('compare', pins.join(','));
  for (const [id, items] of traces) if (items.size) p.append('trace', id + ':' + [...items].join(','));
  for (const id of viewOptions) {
    const el = $(id);
    if (el.type === 'checkbox') {
      if (el.checked !== el.defaultChecked) p.set(id, el.checked ? '1' : '0');
    } else if (el.value && (el.value !== '0' || id.endsWith('Levels'))) p.set(id, el.value);
  }
  const url = location.href.split(/[?#]/)[0] + '?' + p;
  try {
    await navigator.clipboard.writeText(url);
    notice('Link copied');
  } catch {
    window.prompt('Copy this view link', url);
  }
}
function restore() {
  const p = new URLSearchParams(location.search);
  const search = p.get('search') || '';
  for (const id of viewOptions) {
    if (!p.has(id)) continue;
    const el = $(id);
    if (el.type === 'checkbox') el.checked = p.get(id) === '1';
    else if (!el.options || [...el.options].some((o) => o.value === p.get(id))) el.value = p.get(id);
  }
  if (p.has('fixedRate')) {
    const input = $('fixedRate');
    input.value = p.get('fixedRate');
    fixedRate = Number.isFinite(input.valueAsNumber) && input.validity.valid ? input.valueAsNumber : baseRate;
    input.value = fixedRate;
  }
  changeMode(p.get('mode') !== 'charged');
  if (p.get('table') === 'tiers') showTiers(true);
  $('search').value = search;
  const stats = (p.get('stats') || '').split(',').map(Number);
  if (
    p.get('ref') === 'custom' &&
    stats.length === 2 &&
    stats[0] >= (fast ? 0.001 : 0) &&
    stats[0] <= 1000 &&
    stats[1] >= 0.001 &&
    stats[1] <= 100
  ) {
    partner = stats;
    $('dps').value = stats[0];
    $('rate').value = stats[1];
    setReference('custom');
  } else if (p.has('ref') && p.get('ref') !== 'custom') setReference(p.get('ref'));
  selected = p.get('move') || '';
  pins = (p.get('compare') || '').split(',').slice(0, 4);
  for (const trace of p.getAll('trace')) {
    const [id, kinds] = trace.split(':');
    if (pins.includes(id) && kinds)
      traces.set(id, new Set(kinds.split(',').filter((k) => traceKinds.includes(k))));
  }
  if ($('cycleLevels').value || $('tierLevels').value) toggle('editLevels', 'levelOptions', true);
  update();
  if ($('badge').textContent) toggle('filters', 'options', true);
}
wire();
restore();
