// charts.js — enkle diagrammer tegnet som SVG, uden biblioteker.
//
// To slags diagrammer:
//   Charts.line(...)    linjer over tid (fx samlet produktion i år og sidste år)
//   Charts.columns(...) søjler (fx måned for måned eller hele år)
//
// Diagrammerne tegnes i den bredde, de har på skærmen, så tekst altid har
// samme størrelse som resten af siden. Kald dem igen, hvis vinduet ændrer størrelse.
// Farverne ligger i style.css (.series-this, .series-last).
// Stregerne og teksten er større end normalt, så de er lette at se.

const Charts = (() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Opretter et SVG-element med attributter og hænger det på parent
  function svgEl(name, attrs, parent) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (parent) parent.append(node);
    return node;
  }

  function rootFontSize() {
    return parseFloat(getComputedStyle(document.documentElement).fontSize);
  }

  // Runder aksens maksimum op til et pænt tal: 7.539 → 8.000 med trin på 2.000
  function niceScale(max) {
    if (!(max > 0)) return { max: 10, step: 5 };
    const rough = max / 4;
    const power = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = [1, 2, 2.5, 5, 10].map((f) => f * power).find((s) => s >= rough);
    return { max: Math.ceil(max / step) * step, step };
  }

  const formatTick = (n) => n.toLocaleString('da-DK');

  // --- Fælles værktøjstip ---------------------------------------------------

  let tooltip = null;

  // rows: [{ text, strong, keyClass }] — keyClass giver en lille farvestreg foran
  function showTooltip(title, rows, clientX, clientY) {
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.className = 'chart-tooltip';
      document.body.append(tooltip);
    }
    tooltip.replaceChildren();
    const heading = document.createElement('div');
    heading.className = 'chart-tooltip-title';
    heading.textContent = title;
    tooltip.append(heading);
    for (const row of rows) {
      const line = document.createElement('div');
      line.className = 'chart-tooltip-row';
      if (row.keyClass) {
        const key = document.createElement('span');
        key.className = 'chart-key ' + row.keyClass;
        line.append(key);
      }
      const value = document.createElement('strong');
      value.textContent = row.strong;
      line.append(value, document.createTextNode(' ' + row.text));
      tooltip.append(line);
    }
    tooltip.hidden = false;

    // Placér ved musen, men inden for vinduet
    const box = tooltip.getBoundingClientRect();
    let left = clientX + 16;
    let top = clientY + 16;
    if (left + box.width > window.innerWidth - 8) left = clientX - box.width - 16;
    if (top + box.height > window.innerHeight - 8) top = clientY - box.height - 16;
    tooltip.style.left = Math.max(8, left) + 'px';
    tooltip.style.top = Math.max(8, top) + 'px';
  }

  function hideTooltip() {
    if (tooltip) tooltip.hidden = true;
  }

  // Start et nyt diagram i containeren. Giver målene for tegnefladen.
  function setup(container, heightFactor, margins) {
    container.replaceChildren();
    const fs = rootFontSize();
    const width = container.clientWidth;
    const height = Math.round(Math.min(Math.max(width * heightFactor, 14 * fs), 20 * fs));
    const svg = svgEl('svg', { width, height, class: 'chart-svg', role: 'img' }, container);
    const m = {
      top: margins.top * fs,
      right: margins.right * fs,
      bottom: margins.bottom * fs,
      left: margins.left * fs,
    };
    return { svg, fs, width, height, m, plotW: width - m.left - m.right, plotH: height - m.top - m.bottom };
  }

  // Vandrette hjælpelinjer og tal på y-aksen
  function drawYAxis(g, scale, left, right, y) {
    for (let v = 0; v <= scale.max; v += scale.step) {
      svgEl('line', { x1: left, x2: right, y1: y(v), y2: y(v), class: v === 0 ? 'chart-baseline' : 'chart-grid' }, g);
      const label = svgEl('text', { x: left - 8, y: y(v), class: 'chart-axis', 'text-anchor': 'end', 'dominant-baseline': 'middle' }, g);
      label.textContent = formatTick(v);
    }
  }

  // --- Linjediagram -----------------------------------------------------------

  // options:
  //   label:    beskrivelse til skærmlæser
  //   length:   antal punkter på x-aksen (fx 365 dage)
  //   xTicks:   [{ index, label }] — fx første dag i hver måned
  //   series:   [{ name, values: [tal eller null], className, emphasis }]
  //             Tegnes i rækkefølge; den med emphasis: true tegnes øverst.
  //   pointTitle(index): overskrift i værktøjstip, fx "15. august"
  //   formatValue(v):    fx "596 kWh"
  function line(container, options) {
    const { svg, fs, width, height, m, plotW, plotH } = setup(container, 0.25, { top: 1, right: 6, bottom: 2.2, left: 4.2 });
    svg.setAttribute('aria-label', options.label);

    const maxValue = Math.max(...options.series.flatMap((s) => s.values.filter((v) => v !== null)));
    const scale = niceScale(maxValue);
    const x = (i) => m.left + (i / (options.length - 1)) * plotW;
    const y = (v) => m.top + plotH - (v / scale.max) * plotH;

    const g = svgEl('g', {}, svg);
    drawYAxis(g, scale, m.left, m.left + plotW, y);

    for (const tick of options.xTicks) {
      const label = svgEl('text', { x: x(tick.index), y: height - m.bottom + 1.4 * fs, class: 'chart-axis', 'text-anchor': 'start' }, g);
      label.textContent = tick.label;
    }

    // Linjerne. Uden data (null) afbrydes linjen.
    const ordered = options.series.slice().sort((a, b) => Number(a.emphasis) - Number(b.emphasis));
    const ends = [];
    for (const s of ordered) {
      let d = '';
      let lastIndex = -1;
      s.values.forEach((v, i) => {
        if (v === null) return;
        d += (lastIndex === i - 1 && d ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1);
        lastIndex = i;
      });
      if (!d) continue;
      svgEl('path', { d, class: 'chart-line ' + s.className }, g);
      ends.push({ series: s, index: lastIndex, value: s.values[lastIndex] });
    }

    // Prik og tal for enden af hver linje. Står to tal oven i hinanden,
    // vises kun tallet for den vigtigste linje (resten ses i værktøjstip og tabel).
    const emphasized = ends.find((e) => e.series.emphasis);
    for (const end of ends) {
      const ex = x(end.index);
      const ey = y(end.value);
      const collides = emphasized && end !== emphasized &&
        Math.abs(ey - y(emphasized.value)) < 1.6 * fs && Math.abs(ex - x(emphasized.index)) < 7 * fs;
      svgEl('circle', { cx: ex, cy: ey, r: end.series.emphasis ? 6 : 5, class: 'chart-dot ' + end.series.className }, g);
      if (collides) continue;
      const text = svgEl('text', { x: ex + 12, y: ey, class: 'chart-end-label', 'dominant-baseline': 'middle' }, g);
      text.textContent = options.formatValue(end.value);
      if (ex + 12 + text.getComputedTextLength() > width - 4) {
        text.setAttribute('x', ex - 12);
        text.setAttribute('text-anchor', 'end');
        text.setAttribute('y', ey - 1.1 * fs);
      }
    }

    // Lodret streg der følger musen og viser tallene for den dag
    const crosshair = svgEl('line', { y1: m.top, y2: m.top + plotH, class: 'chart-crosshair', visibility: 'hidden' }, svg);
    const hit = svgEl('rect', { x: m.left, y: m.top, width: plotW, height: plotH, fill: 'transparent', tabindex: 0 }, svg);
    let current = emphasized ? emphasized.index : options.length - 1;

    function showAt(index, clientX, clientY) {
      current = Math.max(0, Math.min(options.length - 1, index));
      crosshair.setAttribute('x1', x(current));
      crosshair.setAttribute('x2', x(current));
      crosshair.setAttribute('visibility', 'visible');
      const rows = options.series
        .filter((s) => s.values[current] !== null && s.values[current] !== undefined)
        .map((s) => ({ strong: options.formatValue(s.values[current]), text: s.name, keyClass: s.className }));
      if (rows.length === 0) rows.push({ strong: '', text: 'Ingen tal' });
      showTooltip(options.pointTitle(current), rows, clientX, clientY);
    }

    function hide() {
      crosshair.setAttribute('visibility', 'hidden');
      hideTooltip();
    }

    hit.addEventListener('pointermove', (event) => {
      const box = svg.getBoundingClientRect();
      const index = Math.round(((event.clientX - box.left - m.left) / plotW) * (options.length - 1));
      showAt(index, event.clientX, event.clientY);
    });
    hit.addEventListener('pointerleave', hide);
    hit.addEventListener('blur', hide);
    // Tastatur: fokus viser seneste dag, piletaster flytter én dag
    const showFromKeyboard = () => {
      const box = svg.getBoundingClientRect();
      showAt(current, box.left + x(current), box.top + m.top);
    };
    hit.addEventListener('focus', showFromKeyboard);
    hit.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      current += event.key === 'ArrowRight' ? 1 : -1;
      showFromKeyboard();
    });
  }

  // --- Søjlediagram -------------------------------------------------------------

  // options:
  //   label:       beskrivelse til skærmlæser
  //   categories:  [{ label, shortLabel }] — tekst under søjlerne
  //   series:      [{ name, className, values: [{ value, tip } eller null] }]
  //   valueLabels: true = skriv tallet over hver søjle (hvis der er plads)
  //   formatValue(v)
  function columns(container, options) {
    const { svg, fs, height, m, plotW, plotH } = setup(container, 0.3, { top: 2, right: 1, bottom: 2.2, left: 4.2 });
    svg.setAttribute('aria-label', options.label);

    const values = options.series.flatMap((s) => s.values.filter(Boolean).map((p) => p.value));
    const scale = niceScale(Math.max(...values));
    const y = (v) => m.top + plotH - (v / scale.max) * plotH;
    const base = y(0);

    const g = svgEl('g', {}, svg);
    drawYAxis(g, scale, m.left, m.left + plotW, y);

    const slot = plotW / options.categories.length;
    const gap = 2;
    const n = options.series.length;
    const barW = Math.min(24, (slot * 0.7 - gap * (n - 1)) / n);
    const groupW = n * barW + (n - 1) * gap;

    // Tekst under søjlerne — brug den korte udgave, hvis den lange ikke kan være der
    const labels = options.categories.map((c, i) => {
      const text = svgEl('text', { x: m.left + slot * (i + 0.5), y: height - m.bottom + 1.4 * fs, class: 'chart-axis', 'text-anchor': 'middle' }, g);
      text.textContent = c.label;
      return text;
    });
    if (labels.some((t) => t.getComputedTextLength() > slot - 6)) {
      labels.forEach((t, i) => { t.textContent = options.categories[i].shortLabel || options.categories[i].label; });
    }

    const valueTexts = [];
    options.series.forEach((s, si) => {
      s.values.forEach((point, ci) => {
        if (!point) return;
        const bx = m.left + slot * ci + (slot - groupW) / 2 + si * (barW + gap);
        const top = y(point.value);
        const r = Math.min(4, barW / 2, base - top);
        // Søjle med runde hjørner i toppen og lige bund
        const d = `M${bx},${base} V${top + r} Q${bx},${top} ${bx + r},${top} ` +
          `H${bx + barW - r} Q${bx + barW},${top} ${bx + barW},${top + r} V${base} Z`;
        const bar = svgEl('path', { d, class: 'chart-bar ' + s.className }, g);

        if (options.valueLabels) {
          const t = svgEl('text', { x: bx + barW / 2, y: top - 8, class: 'chart-value', 'text-anchor': 'middle' }, g);
          t.textContent = options.formatValue(point.value);
          valueTexts.push(t);
        }

        // Usynligt, større felt der reagerer på mus og tastatur
        const hit = svgEl('rect', { x: bx - gap, y: m.top, width: barW + 2 * gap, height: plotH, fill: 'transparent', tabindex: 0 }, svg);
        const title = options.categories[ci].label;
        const rows = [{ strong: options.formatValue(point.value), text: s.name + (point.tip ? ' ' + point.tip : ''), keyClass: s.className }];
        hit.addEventListener('pointermove', (event) => {
          bar.classList.add('is-hover');
          showTooltip(title, rows, event.clientX, event.clientY);
        });
        hit.addEventListener('focus', () => {
          const box = svg.getBoundingClientRect();
          bar.classList.add('is-hover');
          showTooltip(title, rows, box.left + bx + barW, box.top + top);
        });
        const off = () => { bar.classList.remove('is-hover'); hideTooltip(); };
        hit.addEventListener('pointerleave', off);
        hit.addEventListener('blur', off);
      });
    });

    // Tal over søjlerne fjernes, hvis de ikke kan være der
    if (valueTexts.some((t) => t.getComputedTextLength() > slot - 4)) valueTexts.forEach((t) => t.remove());
  }

  return { line, columns, hideTooltip };
})();
