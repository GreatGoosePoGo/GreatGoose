// Map coordinates are fixed across partner changes. Only the DPS field changes.
const palette = [
  '#4436b4',
  '#255ee6',
  '#079fea',
  '#09d7d3',
  '#4be39a',
  '#b1e94c',
  '#ffe033',
  '#ff9924',
  '#f7443e',
  '#b5175a',
];
let plotBox;
let zoom = 1,
  center = [0.5, 0.5],
  bounds,
  drag,
  groups;
function resetZoom() {
  zoom = 1;
  center = [0.5, 0.5];
}
function limitCenter() {
  center = center.map((n) => Math.min(1 - 0.5 / zoom, Math.max(0.5 / zoom, n)));
}
function zoomBy(factor) {
  zoom = Math.max(1, Math.min(MAX_ZOOM, zoom * factor));
  if (zoom > 1 && focused && bounds) {
    const [x, y] = coords(focused);
    center = [(x - bounds.x) / bounds.w, (y - bounds.y) / bounds.h];
  }
  limitCenter();
  draw();
}
function coords(m) {
  return fast ? [m.rate, m.dps] : [m.dps, m.rate];
}
function tickStep(range, n) {
  const raw = range / n,
    base = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].find((v) => v * base >= raw) * base;
}
function draw() {
  const w = $('plot').clientWidth,
    h = $('plot').clientHeight;
  if (!w || !h) return;
  const narrow = w < 540;
  const L = narrow ? 48 : 52,
    T = 11,
    W = w - L - 11,
    H = h - T - 48;
  if (W < 1 || H < 1) return;
  bounds = fast
    ? { x: 4, w: 18, y: -0.6, h: 16.6 }
    : {
        x: 0,
        w: Math.max(150, ...all.map((m) => m.dps + 5)),
        y: 0,
        h: Math.max(4.4, ...all.map((m) => m.rate + 0.2)),
      };
  const dx = bounds.w / zoom,
    dy = bounds.h / zoom;
  const xmin = bounds.x + bounds.w * center[0] - dx / 2,
    ymin = bounds.y + bounds.h * center[1] - dy / 2;
  const X = (x) => L + ((x - xmin) * W) / dx,
    Y = (y) => T + H - ((y - ymin) * H) / dy;
  const [a, b] = partner;
  const field = $('field').value,
    isTier = field === 'tier';
  $('scaleTitle').textContent = isTier ? 'Tier score' : 'Cycle DPS';
  $('baseLabel').textContent = isTier ? 'Tier 0' : '20 DPS baseline';
  const costFilter = Number($('cost').value);
  const uniformCost = shown.length && shown.every((m) => m.energy === shown[0].energy) ? shown[0].energy : 0;
  // A single field needs a fixed energy cost to convert DPE to power per cast.
  const mapCost = fast ? 50 : costFilter || uniformCost || 50;
  const barOffset = !fast && mapCost === 100 ? 1 : 0;
  const mixed = !fast && !barOffset && shown.some((m) => m.penalty);
  $('barKey').hidden = fast || (!isTier && !mixed && !barOffset);
  const costKey = isTier ? `Tier background uses ${mapCost} energy` : '';
  const penaltyKey = mixed || barOffset ? '■ One bar · −1 tier' : '';
  $('barKey').textContent = [costKey, penaltyKey].filter(Boolean).join(' · ');
  const D = (x, y) =>
    isTier
      ? tierScore(fast, x, y, tierRate, mapCost) - barOffset
      : fast
        ? cycleDps(y, x, a, b)
        : cycleDps(a, b, x, y);
  const range = all.map((m) => (fast ? cycleDps(m.dps, m.rate, a, b) : cycleDps(a, b, m.dps, m.rate)));
  // Keep the default scale for ordinary rates. At extreme custom rates
  // expand it to include the move scores, independent of search and pan.
  const scores =
    fast && isTier && Math.abs(tierRate) > 2 ? all.map((m) => tierScore(true, m.rate, m.dps, tierRate)) : [];
  const fixedHigh = isTier
    ? fast
      ? Math.max(8, Math.ceil(Math.max(...scores) / 2) * 2)
      : 20
    : Math.max(fast ? 28 : 35, Math.ceil(Math.max(...range) / 5) * 5);
  const fixedLow = isTier
    ? fast
      ? Math.min(-12, Math.floor(Math.min(...scores) / 2) * 2)
      : -16
    : Math.min(fast ? 12 : 10, Math.floor(Math.max(...range) / 2));
  const fitting = $('autoScale').checked && zoom > 1;
  const samples = [];
  if (fitting) {
    for (let i = 0; i < 21; i++)
      for (let j = 0; j < 17; j++) {
        const x = xmin + (dx * (i + 0.5)) / 21,
          y = ymin + (dy * (j + 0.5)) / 17;
        const sample = D(x, y);
        // Outside the move domain the tier field diverges near 0 DPS.
        samples.push(isTier && !fast ? Math.max(-50, sample) : sample);
      }
  }
  const { low, high } = fitColorRange(fixedLow, fixedHigh, zoom, isTier, samples);
  $('zoomLabel').textContent = fmt(zoom) + '×';
  plotBox = { L, T, W, H };
  $('low').textContent = '≤ ' + low;
  $('high').textContent = '≥ ' + high;
  $('ramp').style.background = `linear-gradient(90deg,${palette.join(',')})`;
  $('tierKey').hidden = !$('tiers').checked;
  $('minus').disabled = zoom === 1;
  $('plus').disabled = zoom === MAX_ZOOM;
  const canvas = $('plot').querySelector('canvas');
  const ctx = canvas.getContext('2d');
  Object.assign(canvas.style, { top: T + 'px', left: L + 'px', width: W + 'px', height: H + 'px' });
  const nx = (canvas.width = Math.max(256, Math.min(W, 450))),
    ny = (canvas.height = Math.min(H, 240));
  const gradient = ctx.createLinearGradient(0, 0, 256, 0);
  palette.forEach((c, i) => gradient.addColorStop(i / (palette.length - 1), c));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 1);
  const rgb = new Uint32Array(ctx.getImageData(0, 0, 256, 1).data.buffer);
  const img = ctx.createImageData(nx, ny),
    pixels = new Uint32Array(img.data.buffer);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = D(xmin + ((i + 0.5) * dx) / nx, ymin + dy - ((j + 0.5) * dy) / ny);
      pixels[j * nx + i] = rgb[Math.max(0, Math.min(255, Math.round((255 * (k - low)) / (high - low))))];
    }
  ctx.putImageData(img, 0, 0);
  let grid = '',
    ticks = '',
    paths = '',
    labels = '',
    dots = '';
  const text = (x, y, s, cls = '', anchor = 'middle') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${escapeText(s)}</text>`;
  const xs = tickStep(dx, W / 46),
    ys = tickStep(dy, H / 34);
  for (let x = Math.ceil(xmin / xs - 1e-8) * xs; x <= xmin + dx + 1e-8; x += xs) {
    grid += `M${X(x)},${T}v${H}`;
    ticks += text(X(x), T + H + 18, +x.toFixed(3));
  }
  for (let y = Math.max(0, Math.ceil(ymin / ys - 1e-8) * ys); y <= ymin + dy + 1e-8; y += ys) {
    grid += `M${L},${Y(y)}h${W}`;
    ticks += text(L - 8, Y(y) + 4, +y.toFixed(3), '', 'end');
  }
  ticks += text(L + W / 2, h - 3, fast ? 'Energy per second (EPS)' : 'Damage per second (DPS)', 'axis');
  ticks += `<g transform="translate(${narrow ? 11 : 15},${T + H / 2}) rotate(-90)">${text(0, 0, fast ? 'Damage per second (DPS)' : 'Damage per energy (DPE)', 'axis')}</g>`;
  groups = new Map();
  for (const m of shown) {
    const [x, y] = coords(m),
      key = x + ',' + y;
    if (!groups.has(key)) groups.set(key, { x: X(x), y: Y(y), moves: [] });
    groups.get(key).moves.push(m);
  }
  const visible = [...groups.values()].filter(
    (g) => g.x >= L - 0.01 && g.x <= L + W + 0.01 && g.y >= T - 0.01 && g.y <= T + H + 0.01,
  );
  const boxes = visible.map((g) => [g.x - 7, g.y - 7, g.x + 7, g.y + 7]);
  function reserve(x, y, len, height) {
    if (x < L + 2 || x + len > L + W - 2 || y < T + 2 || y + height > T + H - 2) return false;
    if (boxes.some(([l, t, r, d]) => x < r && x + len > l && y < d && y + height > t)) return false;
    boxes.push([x, y, x + len, y + height]);
    return true;
  }
  const notes = [],
    curves = new Map(),
    vectors = new Map();
  function addCurve(mode, k, custom = false, move = null) {
    const label = k;
    if (mode === 'tier' && !fast)
      k = chargedContourLevel(k, move?.energy ?? mapCost, move?.penalty ?? barOffset);
    const key = mode + ':' + k.toFixed(9);
    if (!curves.has(key) || custom) curves.set(key, { mode, k, label, custom, move });
  }
  const valueAt = (mode, m) => (mode === 'cycle' ? m.cycle : m.score);
  const short = (n) => (Math.abs(n) < 1e-12 ? 0 : Number(n.toPrecision(4)));
  function addMove(m, kinds) {
    const [x, y] = coords(m);
    const details = [];
    for (const mode of ['cycle', 'tier'])
      if (kinds.has(mode)) {
        const k = valueAt(mode, m);
        details.push(
          `<b class="${mode === 'cycle' ? 'cycle' : 'tierLine'}">${mode === 'cycle' ? 'DPS' : 'Tier'} ${short(k)}</b>`,
        );
        addCurve(mode, k, true, m);
      }
    if (kinds.has('vector')) {
      const g = moveGradient(field, fast, x, y, a, b, tierRate, m.energy);
      vectors.set(x + ',' + y, { x, y, g });
      details.push(`∇${isTier ? 'T' : 'D'} = (${g.map(short).join(', ')})`);
    }
    if (details.length) notes.push(`<span>${escapeText(m.name)} · ${details.join(' · ')}</span>`);
  }
  let invalid = false;
  for (const mode of ['cycle', 'tier']) {
    const levels = $(mode + 'Levels')
      .value.trim()
      .replaceAll('−', '-')
      .split(/[,;\s]+/)
      .filter(Boolean);
    if (levels.length > 8) invalid = true;
    for (const raw of levels.slice(0, 8)) {
      const k = Number(raw);
      if (!Number.isFinite(k) || (mode === 'cycle' && k <= 0)) {
        invalid = true;
        continue;
      }
      addCurve(mode, k, true);
    }
  }
  $('levelError').hidden = !invalid;
  for (const [id, options] of traces) {
    const m = pinnedRows.find((m) => m.id === id);
    if (m && m.id !== focused?.id) addMove(m, options);
  }
  if (focused) {
    const options = new Set(traces.get(focused.id));
    if ($('track').checked) options.add(field);
    if ($('vector').checked) options.add('vector');
    addMove(focused, options);
  }
  $('readout').hidden = !notes.length;
  $('readout').innerHTML = notes.join('');
  const base = isTier ? 0 : BASE_DPS;
  $('baseLabel').hidden = !$('lines').checked;
  if ($('lines').checked) {
    const step =
      fitting || (isTier && fast && high - low > 28)
        ? tickStep(high - low, narrow ? 6 : 10)
        : isTier
          ? fast
            ? 2
            : 4
          : high > 60
            ? tickStep(high, 12)
            : fast
              ? 2
              : 5;
    addCurve(field, base);
    const start = fitting ? Math.floor(low / step) - 1 : isTier ? Math.floor(low / step) : 1;
    for (let i = start; i <= Math.ceil(high / step) + 2 && i < start + 40; i++) {
      if (isTier || i > 0) addCurve(field, i * step);
    }
  }
  let overlay = '';
  for (const { mode, k, label, custom, move } of curves.values()) {
    const baseline = label === base && mode === field;
    const samples = new Set();
    // Sample on both axes so near-horizontal branches reach the plot edge.
    for (let i = 0; i <= 180; i++) {
      const t = i / 180;
      samples.add(fast ? xmin + t * dx : ymin + t * dy);
      if (!fast) {
        const h = xmin + t * dx;
        const v =
          mode === 'cycle' ? (h * (k - a)) / (b * (h - k)) : ((k / 10 + baseRate) * h) / (h - BASE_DPS);
        if (v >= ymin && v <= ymin + dy) samples.add(v);
      }
    }
    if (move) samples.add(coords(move)[fast ? 0 : 1]);
    let path = '',
      pen = false;
    const spots = [];
    for (const t of [...samples].sort((p, q) => p - q)) {
      const z = contourAt(mode, fast, k, t, a, b, tierRate);
      const px = X(fast ? t : z),
        py = Y(fast ? z : t);
      if (!Number.isFinite(px + py) || px < L - W || px > L + 2 * W || py < T - H || py > T + 2 * H) {
        pen = false;
        continue;
      }
      path += (pen ? 'L' : 'M') + px.toFixed(2) + ',' + py.toFixed(2);
      pen = true;
      if (px > L + 13 && px < L + W - 13 && py > T + 12 && py < T + H - 12) spots.push([px, py]);
    }
    if (!path) continue;
    const color = custom ? (mode === 'cycle' ? '#124bb5' : '#88219e') : baseline ? '#246377' : '#13234e80';
    const dash = custom ? mode === 'tier' : baseline;
    const line = `<path class="${custom ? 'custom' : 'regular'}-${mode}" d="${path}" stroke="${color}" stroke-width="${custom ? 2.5 : baseline ? 2 : 1}" ${dash ? 'stroke-dasharray="6 4"' : ''} fill="none"/>`;
    if (custom) overlay += line;
    else paths += line;
    const name = custom ? (mode === 'cycle' ? 'D ' : 'T ') + fmt(label) : String(fmt(label));
    const len = 7 * name.length + 6;
    for (const [px, py] of spots) {
      if (reserve(px - len / 2, py - 8, len, 16)) {
        labels += text(px, py + 4, name, 'level' + (custom ? ' ' + mode + 'Label' : ''));
        break;
      }
    }
  }
  paths += overlay;
  let arrows = '';
  for (const { x, y, g } of vectors.values()) {
    const px = X(x),
      py = Y(y);
    if (px < L || px > L + W || py < T || py > T + H) continue;
    const [vx, vy] = screenGradient(g, W / dx, H / dy);
    const norm = Math.hypot(vx, vy);
    if (!norm) continue;
    const ux = vx / norm,
      uy = vy / norm;
    const room = Math.min(
      ux > 0 ? (L + W - px) / ux : ux < 0 ? (L - px) / ux : Infinity,
      uy > 0 ? (T + H - py) / uy : uy < 0 ? (T - py) / uy : Infinity,
    );
    const length = Math.min(narrow ? 42 : 58, room - 2);
    const end = Math.max(16, length);
    const angle = (Math.atan2(vy, vx) * 180) / Math.PI;
    const ex = px + end * ux,
      ey = py + end * uy;
    boxes.push([Math.min(px, ex) - 5, Math.min(py, ey) - 5, Math.max(px, ex) + 5, Math.max(py, ey) + 5]);
    arrows += `<g class="vector" transform="translate(${px} ${py}) rotate(${angle})">
       <path d="M10 0H${end}m-8 -5 8 5 -8 5" stroke="white" stroke-width="5" stroke-linejoin="round" fill="none"/>
       <path d="M10 0H${end}m-8 -5 8 5 -8 5" stroke="#0f203b" stroke-width="2.5" stroke-linejoin="round" fill="none"/></g>`;
  }
  if ($('frontier').checked || $('only').checked) {
    const front = ranked
      .filter((m) => m.frontier)
      .map(coords)
      .sort((p, q) => p[0] - q[0]);
    paths += `<polyline points="${front.map(([x, y]) => X(x) + ',' + Y(y)).join(' ')}" fill="none" stroke="#773295" stroke-width="2.5"/>`;
  }
  const active = (g) => g.moves.includes(focused);
  visible.sort((p, q) => Number(active(q)) - Number(active(p)));
  let nLabels = 0;
  ctx.font = '600 12px Segoe UI, Arial, sans-serif';
  for (const { x, y, moves } of visible) {
    const current = moves.includes(focused),
      m = current ? focused : moves[0];
    const pinned = moves.some((row) => pins.includes(row.id));
    const fill = $('tiers').checked
      ? m.tier > 0
        ? '#02775e'
        : m.tier < 0
          ? '#b34827'
          : '#52617c'
      : '#102952';
    const r = current ? 7 : moves.length > 1 ? 6 : 4.8;
    const dot = `<g class="point" role="button" tabindex="0" data-id="${m.id}" aria-label="${escapeText(moves.map((v) => v.name).join(', '))}, ${m.cycle.toFixed(2)} cycle DPS" transform="translate(${x},${y})">
          <circle r="10" fill="transparent"/>
          ${current || pinned ? `<circle r="10" fill="white" stroke="${current ? '#173d94' : '#883dba'}" stroke-width="2"/>` : ''}
          ${m.penalty ? `<rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="1.5"` : `<circle r="${r}"`} fill="${fill}" stroke="white" stroke-width="1.7"/></g>`;
    dots = current ? dots + dot : dot + dots;
    if (!current && (!$('names').checked || nLabels >= (narrow ? 5 : 11))) continue;
    const name = m.name + (moves.length > 1 && !current ? ' +' + (moves.length - 1) : '');
    const len = ctx.measureText(name).width + (current ? 20 : 6),
      height = current ? 24 : 17;
    const gap = current ? 15 : 9;
    for (const [left, top] of [
      [x + gap, y - height / 2],
      [x - len - gap, y - height / 2],
      [x - len / 2, y - gap - height],
      [x - len / 2, y + gap],
      [x + gap, y - gap - height],
      [x - len - gap, y + gap],
    ]) {
      if (!reserve(left, top, len, height)) continue;
      if (current)
        labels += `<rect x="${left}" y="${top}" width="${len}" height="24" rx="5" fill="#153e94"/>`;
      labels += text(left + len / 2, top + height / 2 + 4, name, current ? 'activeName' : 'name');
      nLabels++;
      break;
    }
  }
  if (!visible.length)
    labels += text(
      L + W / 2,
      T + H / 2,
      shown.length ? 'Reset zoom to see moves' : 'No moves match these filters',
      'name',
    );
  $('chart').innerHTML =
    `<defs><clipPath id="clip"><rect x="${L}" y="${T}" width="${W}" height="${H}"/></clipPath></defs>
      <path d="${grid}" stroke="#ffffff55" stroke-width="1"/><g clip-path="url(#clip)">${paths}</g>${ticks}${labels}${dots}${arrows}`;

  $('chart').style.cursor = zoom > 1 ? 'grab' : 'default';
  $('tip').hidden = true;
}
function showTip(el) {
  const m = shown.find((v) => v.id === el.dataset.id);
  if (!m) return;
  const g = groups.get(coords(m).join(',')),
    tip = $('tip');
  tip.innerHTML = `<b>${g.moves.map((v) => escapeText(v.name)).join(' · ')}</b>
      <small>${fmt(m.dps)} DPS &nbsp; ${fmt(m.rate)} ${fast ? 'EPS' : 'DPE'} &nbsp; ${m.cycle.toFixed(2)} Cycle DPS · Tier score ${fmt(m.score)}</small>`;
  tip.hidden = false;
  tip.style.left =
    Math.max(0, Math.min(g.x - tip.offsetWidth / 2, $('plot').clientWidth - tip.offsetWidth)) + 'px';
  tip.style.top = (g.y > tip.offsetHeight + 18 ? g.y - tip.offsetHeight - 14 : g.y + 14) + 'px';
}
function wirePlot() {
  const svg = $('chart');
  for (const event of ['pointerover', 'focusin'])
    svg.addEventListener(event, (e) => {
      const el = e.target.closest('.point');
      if (el && !drag) showTip(el);
    });
  for (const event of ['pointerout', 'focusout']) svg.addEventListener(event, () => ($('tip').hidden = true));
  svg.addEventListener('click', (e) => {
    const el = e.target.closest('.point');
    if (el && e.detail === 0) selectMove(el.dataset.id);
  });
  svg.addEventListener('keydown', (e) => {
    if (['Enter', ' '].includes(e.key) && e.target.closest('.point')) {
      e.preventDefault();
      e.target.closest('.point').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      svg.querySelector('.point:last-child')?.focus();
    }
  });
  // Capture on the SVG root so repainting its point nodes never drops a pinch.
  const contacts = new Map();
  let suppressClick = false,
    frame = 0;
  const paint = () => {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        draw();
      });
  };
  const local = (x, y) => {
    const rect = svg.getBoundingClientRect(),
      { L, T, W, H } = plotBox;
    return [(x - rect.left - L) / W, 1 - (y - rect.top - T) / H];
  };
  function fingers() {
    const [p, q] = contacts.values();
    if (!q) return { point: local(p.x, p.y), distance: 0 };
    return {
      point: local((p.x + q.x) / 2, (p.y + q.y) / 2),
      distance: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)),
    };
  }
  function begin() {
    drag = contacts.size ? { ...fingers(), zoom, center } : null;
  }
  svg.onpointerdown = (e) => {
    if (!plotBox || e.button !== 0 || contacts.size >= 2) return;
    if (!contacts.size) suppressClick = false;
    contacts.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      id: e.target.closest('.point')?.dataset.id,
    });
    if (contacts.size === 2) suppressClick = true;
    svg.setPointerCapture(e.pointerId);
    begin();
  };
  svg.onpointermove = (e) => {
    const p = contacts.get(e.pointerId);
    if (!drag || !p) return;
    const lastY = p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(p.x - p.startX, p.y - p.startY) > 5) suppressClick = true;
    if (!suppressClick) return;
    if (contacts.size === 1 && drag.zoom === 1) {
      if (e.pointerType === 'touch') window.scrollBy(0, lastY - p.y);
      return;
    }
    const current = fingers();
    const factor = drag.distance ? current.distance / drag.distance : 1;
    ({ zoom, center } = anchoredView(drag.zoom, drag.center, drag.point, current.point, factor));
    paint();
  };
  function release(e) {
    const p = contacts.get(e.pointerId);
    if (!p) return;
    contacts.delete(e.pointerId);
    if (e.type !== 'pointerup') suppressClick = true;
    begin();
    if (!suppressClick && p.id && shown.some((m) => m.id === p.id)) selectMove(p.id);
  }
  svg.onpointercancel = svg.onpointerup = svg.onlostpointercapture = release;
  svg.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey || !plotBox) return;
      e.preventDefault();
      const point = local(e.clientX, e.clientY);
      const factor = Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * 0.012);
      ({ zoom, center } = anchoredView(zoom, center, point, point, factor));
      paint();
    },
    { passive: false },
  );
  $('minus').onclick = () => zoomBy(0.5);
  $('plus').onclick = () => zoomBy(2);
  $('fit').onclick = () => {
    resetZoom();
    draw();
  };
  new ResizeObserver(draw).observe($('plot'));
}
