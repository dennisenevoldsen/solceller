// report.js — rapport-siden: året indtil nu, seneste periode, måneder og hele år.
// Tallene regnes ud i calc.js, diagrammerne tegnes af charts.js.

const Report = (() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  // Farveklasser (se style.css): i år er blå og fremhævet, sidste år er grå
  const THIS = 'series-this';
  const LAST = 'series-last';

  // Navne til de to år. Er rapportens år det nuværende: "I år (2026/27)" og
  // "Sidste år (2025/26)". Ellers (ingen tal siden 1. august) bare "2025/26" og "2024/25".
  function yearNames(year) {
    if (year === Calc.reportingYear(Calc.today())) {
      return { this: `I år (${Format.year(year)})`, last: `Sidste år (${Format.year(year - 1)})` };
    }
    return { this: Format.year(year), last: Format.year(year - 1) };
  }

  // --- Små byggeklodser -----------------------------------------------------

  function setText(id, text) {
    $(id).textContent = text;
  }

  // Forklaring over et diagram. kind: 'line' eller 'bar'
  function legend(container, items, kind) {
    container.replaceChildren();
    for (const item of items) {
      const row = document.createElement('span');
      row.className = 'legend-item';
      const key = document.createElement('span');
      key.className = `chart-key ${kind === 'bar' ? 'chart-key-bar' : ''} ${item.className}`;
      row.append(key, document.createTextNode(item.name));
      container.append(row);
    }
  }

  // Tabel med overskrifter og rækker. Tal-kolonner højrestilles.
  function table(container, headers, rows) {
    const tableEl = document.createElement('table');
    const headRow = tableEl.createTHead().insertRow();
    headers.forEach((text, i) => {
      const th = document.createElement('th');
      th.textContent = text;
      if (i > 0) th.className = 'num';
      headRow.append(th);
    });
    const body = tableEl.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      row.forEach((text, i) => {
        const td = tr.insertCell();
        td.textContent = text;
        if (i > 0) td.className = 'num';
      });
    }
    container.replaceChildren(tableEl);
  }

  const kwhOrDash = (v) => (v === null || v === undefined ? '–' : Format.kwh(v));

  // --- Afsnit ------------------------------------------------------------------

  // Tre tal øverst: i år til dato, sidste år til samme dato, forskel
  function renderKpis(entries, last, year) {
    const thisYtd = Calc.yearToDate(entries, last.date);
    const lastYtd = Calc.yearToDate(entries, Calc.oneYearEarlier(last.date));
    const until = Format.dayMonth(last.date);

    const names = yearNames(year);
    setText('kpi-this-label', `${names.this} til ${until}`);
    setText('kpi-this', kwhOrDash(thisYtd));
    setText('kpi-last-label', `${names.last} til ${until}`);
    setText('kpi-last', kwhOrDash(lastYtd));

    const diffSub = $('kpi-diff-sub');
    if (thisYtd === null || lastYtd === null || lastYtd === 0) {
      setText('kpi-diff', '–');
      diffSub.textContent = '';
      return;
    }
    const diff = thisYtd - lastYtd;
    const percent = Math.round(Math.abs(diff) / lastYtd * 100);
    setText('kpi-diff', (diff > 0 ? '+' : diff < 0 ? '−' : '') + Format.kwh(Math.abs(diff)));
    // Pil og ord, så betydningen ikke kun ligger i farven
    diffSub.textContent = diff >= 0 ? `▲ ${percent} % mere end sidste år` : `▼ ${percent} % mindre end sidste år`;
    diffSub.className = 'sub ' + (diff >= 0 ? 'delta-up' : 'delta-down');
  }

  // Linjediagram: samlet produktion fra 1. august, i år og sidste år
  function renderYearChart(entries, year) {
    const thisValues = Calc.cumulativeByDay(entries, year);
    const lastValues = Calc.cumulativeByDay(entries, year - 1);
    const firstDay = year + '-08-01';

    const names = yearNames(year);
    const series = [];
    if (lastValues) series.push({ name: names.last, values: lastValues, className: LAST });
    if (thisValues) series.push({ name: names.this, values: thisValues, className: THIS, emphasis: true });

    $('card-year').hidden = series.length === 0;
    if (series.length === 0) return;

    const length = Math.max(...series.map((s) => s.values.length));
    const xTicks = [];
    for (let i = 0; i < 12; i++) {
      const month = ((i + 7) % 12) + 1;
      const monthYear = month >= 8 ? year : year + 1;
      const firstOfMonth = `${monthYear}-${String(month).padStart(2, '0')}-01`;
      xTicks.push({ index: Calc.daysBetween(firstDay, firstOfMonth), label: Format.monthShort(month) });
    }

    legend($('legend-year'), series.slice().reverse(), 'line');
    Charts.line($('chart-year'), {
      label: 'Samlet produktion fra 1. august, i år og sidste år',
      length,
      xTicks,
      series,
      pointTitle: (i) => Format.dayMonth(Calc.addDays(firstDay, i)),
      formatValue: Format.kwh,
    });

    // Tabel: samlet ved udgangen af hver måned
    const rows = xTicks.map((tick, i) => {
      const endIndex = i < 11 ? xTicks[i + 1].index - 1 : length - 1;
      const value = (values) => (values ? values[endIndex] : null);
      return [Format.monthName(((i + 7) % 12) + 1), kwhOrDash(value(thisValues)), kwhOrDash(value(lastValues))];
    });
    table($('table-year'), ['Til og med', Format.year(year), Format.year(year - 1)], rows);
  }

  // Seneste periode mellem to aflæsninger og de samme datoer sidste år
  function renderLatestPeriod(entries) {
    const result = Calc.latestPeriodComparison(entries);
    setText('period-sub', `Fra ${Format.date(result.from)} til ${Format.date(result.to)} (${Format.days(result.current.days)})`);
    setText('period-this', Format.kwh(result.current.kwh));
    setText('period-this-sub', Format.perDay(result.current.perDay));
    if (result.lastYear) {
      setText('period-last-label', `Samme dage sidste år (${Format.dayMonth(result.lastYear.from)} – ${Format.date(result.lastYear.to)})`);
      setText('period-last', Format.kwh(result.lastYear.kwh));
      setText('period-last-sub', Format.perDay(result.lastYear.perDay));
    } else {
      setText('period-last-label', 'Samme dage sidste år');
      setText('period-last', '–');
      setText('period-last-sub', 'Ingen tal');
    }
  }

  // Søjler: måned for måned, i år og sidste år
  function renderMonthChart(entries, last, year) {
    const thisMonths = Calc.monthlyTotals(entries, year);
    const lastMonths = Calc.monthlyTotals(entries, year - 1);

    const point = (m) => {
      if (m.kwh === null) return null;
      const notes = [];
      if (m.partial) notes.push(`til ${Format.dayMonth(last.date)}`);
      if (m.estimated) notes.push('anslået');
      return { value: m.kwh, tip: notes.length ? `(${notes.join(', ')})` : '' };
    };

    const names = yearNames(year);
    // I år står til venstre i hver måned, sidste år til højre — samme rækkefølge i forklaringen
    const series = [
      { name: names.this, className: THIS, values: thisMonths.map(point) },
      { name: names.last, className: LAST, values: lastMonths.map(point) },
    ];
    legend($('legend-month'), series, 'bar');
    Charts.columns($('chart-month'), {
      label: 'Produktion måned for måned, i år og sidste år',
      categories: thisMonths.map((m) => ({ label: Format.monthName(m.month), shortLabel: Format.monthShort(m.month) })),
      series,
      valueLabels: false,
      formatValue: Format.kwh,
    });

    // Forklaring af anslåede og ufærdige måneder
    const notes = [];
    const partial = thisMonths.find((m) => m.partial && m.kwh !== null);
    if (partial) {
      const name = Format.monthName(partial.month);
      notes.push(`${name[0].toUpperCase() + name.slice(1)} ${partial.year} er kun til ${Format.dayMonth(last.date)}.`);
    }
    const shown = thisMonths.concat(lastMonths).filter((m) => m.kwh !== null);
    if (shown.some((m) => m.estimated)) {
      notes.push('Nogle måneder er anslået, fordi der ikke er aflæst ved månedsskiftet.');
    }
    setText('month-note', notes.join(' '));
    $('month-note').hidden = notes.length === 0;

    const rows = thisMonths.map((m, i) => [Format.monthName(m.month), kwhOrDash(m.kwh), kwhOrDash(lastMonths[i].kwh)]);
    table($('table-month'), ['Måned', Format.year(year), Format.year(year - 1)], rows);
  }

  // Søjler: hvert helt rapporteringsår
  function renderYearTotals(entries) {
    const totals = Calc.yearTotals(entries);
    $('card-totals').hidden = totals.length === 0;
    if (totals.length === 0) return;

    Charts.columns($('chart-totals'), {
      label: 'Produktion for hvert helt år',
      categories: totals.map((t) => ({ label: Format.year(t.year), shortLabel: Format.yearShort(t.year) })),
      series: [{ name: 'Hele året', className: THIS, values: totals.map((t) => ({ value: t.kwh })) }],
      valueLabels: true,
      formatValue: Format.number,
    });

    const rows = totals.slice().reverse().map((t) => [Format.year(t.year), Format.kwh(t.kwh)]);
    table($('table-totals'), ['År', 'Produktion'], rows);
  }

  // --- Hele siden ----------------------------------------------------------------

  function render(entries) {
    const enough = entries.length >= 2;
    $('report-empty').hidden = enough;
    $('report-content').hidden = !enough;
    if (!enough) return;

    const last = entries[entries.length - 1];
    const year = Calc.reportingYear(last.date);

    renderKpis(entries, last, year);
    renderYearChart(entries, year);
    renderLatestPeriod(entries);
    renderMonthChart(entries, last, year);
    renderYearTotals(entries);
  }

  return { render };
})();
