// calc.js — alle beregninger ud fra Dato, Invert 1 og Invert 2.
//
// En indberetning ser sådan ud:  { date: "2026-09-01", inv1: 49568, inv2: 51800 }
// Invert 1 og 2 er målerstande i kWh, som kun stiger. Alt andet regnes ud.
// Datoer er altid tekst "ÅÅÅÅ-MM-DD", så der ikke opstår tidszone-fejl.
// Listen af indberetninger er altid sorteret med ældste først.

const Calc = (() => {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;

  // Højeste produktion hidtil (2014–2026) er 63 kWh på én dag.
  // Mere end 80 kWh om dagen er næsten sikkert en tastefejl.
  const MAX_KWH_PER_DAY = 80;

  // Advarsel om at den ene inverter leverer for lidt. Afprøvet mod data
  // 2014–2026: om vinteren giver skygge store udsving, derfor kræves mindst
  // 100 kWh i alt over perioden, før der advares.
  const IMBALANCE_DAYS = 30;
  const IMBALANCE_MIN_KWH = 100;
  const IMBALANCE_RATIO = 0.7;

  // --- Datoer -------------------------------------------------------------

  function dateToNumber(iso) {
    const [year, month, day] = iso.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  }

  // Antal dage fra dato a til dato b
  function daysBetween(a, b) {
    return Math.round((dateToNumber(b) - dateToNumber(a)) / DAY_MS);
  }

  function addDays(iso, days) {
    return new Date(dateToNumber(iso) + days * DAY_MS).toISOString().slice(0, 10);
  }

  // Dagens dato på denne computer som "ÅÅÅÅ-MM-DD"
  function today() {
    const d = new Date();
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-');
  }

  // Samme dato et år før. 29. februar bliver til 28. februar.
  function oneYearEarlier(iso) {
    const rest = iso.slice(4) === '-02-29' ? '-02-28' : iso.slice(4);
    return (Number(iso.slice(0, 4)) - 1) + rest;
  }

  function isValidDate(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    return new Date(dateToNumber(iso)).toISOString().slice(0, 10) === iso;
  }

  function isReading(value) {
    return Number.isInteger(value) && value >= 0;
  }

  // --- Rapporteringsår (1. august – 31. juli) -----------------------------

  // Årstallet hvor rapporteringsåret starter: 2026-09-01 → 2026, 2026-07-31 → 2025
  function reportingYear(iso) {
    const year = Number(iso.slice(0, 4));
    const month = Number(iso.slice(5, 7));
    return month >= 8 ? year : year - 1;
  }

  // --- Målerstande og produktion ------------------------------------------

  function total(entry) {
    return entry.inv1 + entry.inv2;
  }

  // Ny liste sorteret efter dato, ældste først
  function sortEntries(entries) {
    return entries.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  // Anslået samlet målerstand (Invert 1 + 2) på en dato.
  // Ligger datoen mellem to indberetninger, fordeles produktionen jævnt
  // over dagene. Giver null, hvis datoen ligger uden for de data vi har.
  function totalOn(entries, date) {
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const next = entries[i + 1];
      if (entry.date === date) return total(entry);
      if (next && entry.date < date && date < next.date) {
        const share = daysBetween(entry.date, date) / daysBetween(entry.date, next.date);
        return total(entry) + (total(next) - total(entry)) * share;
      }
    }
    return null;
  }

  // Produktion i rapporteringsåret fra 1. august til og med datoen.
  // Nulpunktet er målerstanden 31. juli. Giver null, hvis der mangler data
  // (fx det første, ufuldstændige år 2013/14).
  function yearToDate(entries, date) {
    const start = totalOn(entries, reportingYear(date) + '-07-31');
    const end = totalOn(entries, date);
    if (start === null || end === null) return null;
    return Math.round(end - start);
  }

  // Produktion fra en indberetning til den næste
  function period(previous, current) {
    const days = daysBetween(previous.date, current.date);
    const kwh = total(current) - total(previous);
    return { days, kwh, perDay: days > 0 ? kwh / days : null };
  }

  // Har den ene inverter leveret meget mindre end den anden den seneste
  // måned? Giver null, hvis alt ser normalt ud.
  function imbalance(entries) {
    if (entries.length < 2) return null;
    const last = entries[entries.length - 1];
    const cutoff = addDays(last.date, -IMBALANCE_DAYS);

    // Start ved den seneste indberetning, der er mindst 30 dage gammel
    let start = null;
    for (let i = entries.length - 2; i >= 0; i--) {
      if (entries[i].date <= cutoff) {
        start = entries[i];
        break;
      }
    }
    if (!start) return null;

    const kwh1 = last.inv1 - start.inv1;
    const kwh2 = last.inv2 - start.inv2;
    if (kwh1 + kwh2 < IMBALANCE_MIN_KWH) return null;
    if (Math.min(kwh1, kwh2) >= IMBALANCE_RATIO * Math.max(kwh1, kwh2)) return null;

    const weak = kwh1 < kwh2 ? 1 : 2;
    return {
      weak,
      strong: weak === 1 ? 2 : 1,
      weakKwh: Math.min(kwh1, kwh2),
      strongKwh: Math.max(kwh1, kwh2),
      fromDate: start.date,
    };
  }

  // --- Rapport ------------------------------------------------------------

  // Sidste dag i en måned: lastDayOfMonth(2026, 2) → "2026-02-28"
  function lastDayOfMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  }

  // Produktion dag for dag i et rapporteringsår, lagt sammen fra 1. august.
  // Giver en liste med ét tal pr. dag (index 0 = 1. august). Dage efter
  // seneste indberetning er null. Giver null, hvis årets nulpunkt mangler.
  function cumulativeByDay(entries, year) {
    const start = totalOn(entries, year + '-07-31');
    if (start === null) return null;
    const days = daysBetween(year + '-07-31', (year + 1) + '-07-31');
    const values = [];
    for (let i = 1; i <= days; i++) {
      const value = totalOn(entries, addDays(year + '-07-31', i));
      values.push(value === null ? null : Math.round(value - start));
    }
    return values;
  }

  // Er der en aflæsning højst én dag fra datoen? Ellers er tallet anslået.
  function hasReadingNear(entries, date) {
    return entries.some((e) => Math.abs(daysBetween(e.date, date)) <= 1);
  }

  // Produktion pr. måned i et rapporteringsår (august til juli).
  // Hver måned: { year, month, kwh, partial, estimated } — kwh er null,
  // hvis der ikke er data. partial = måneden er ikke slut i data endnu.
  function monthlyTotals(entries, year) {
    const last = entries.length ? entries[entries.length - 1].date : null;
    const months = [];
    for (let i = 0; i < 12; i++) {
      const y = i < 5 ? year : year + 1;
      const m = ((i + 7) % 12) + 1; // 8, 9, 10, 11, 12, 1, ..., 7
      const startDate = m === 1 ? lastDayOfMonth(y - 1, 12) : lastDayOfMonth(y, m - 1);
      const monthEnd = lastDayOfMonth(y, m);
      const endDate = last && last < monthEnd ? last : monthEnd;
      const start = totalOn(entries, startDate);
      const end = endDate > startDate ? totalOn(entries, endDate) : null;
      months.push({
        year: y,
        month: m,
        kwh: start === null || end === null ? null : Math.round(end - start),
        partial: endDate < monthEnd,
        estimated: !hasReadingNear(entries, startDate) || !hasReadingNear(entries, endDate),
      });
    }
    return months;
  }

  // Produktion for hvert helt rapporteringsår: [{ year: 2014, kwh: 7048 }, ...]
  function yearTotals(entries) {
    if (entries.length === 0) return [];
    const totals = [];
    const first = reportingYear(entries[0].date);
    const last = reportingYear(entries[entries.length - 1].date);
    for (let year = first; year <= last; year++) {
      const start = totalOn(entries, year + '-07-31');
      const end = totalOn(entries, (year + 1) + '-07-31');
      if (start !== null && end !== null) totals.push({ year, kwh: Math.round(end - start) });
    }
    return totals;
  }

  // Seneste periode (mellem de to seneste indberetninger) sammenlignet med
  // de samme datoer et år før. lastYear er null, hvis der mangler data.
  function latestPeriodComparison(entries) {
    if (entries.length < 2) return null;
    const previous = entries[entries.length - 2];
    const last = entries[entries.length - 1];
    const current = period(previous, last);
    const from = oneYearEarlier(previous.date);
    const to = oneYearEarlier(last.date);
    const start = totalOn(entries, from);
    const end = totalOn(entries, to);
    let lastYear = null;
    if (start !== null && end !== null) {
      const days = daysBetween(from, to);
      lastYear = { from, to, days, kwh: Math.round(end - start), perDay: (end - start) / days };
    }
    return { from: previous.date, to: last.date, current, lastYear };
  }

  // --- Kontrol af tal -----------------------------------------------------

  // Tjekker en ny indberetning, før den gemmes.
  //   errors:   noget der skal rettes, før der kan gemmes
  //   warnings: noget brugeren skal bekræfte
  //   previous: indberetningen lige før (til "siden sidst")
  function checkEntry(entries, entry, todayIso) {
    const errors = [];
    const warnings = [];
    let previous = null;
    let next = null;
    let existing = null;

    for (const e of entries) {
      if (e.date < entry.date) previous = e;
      else if (e.date === entry.date) existing = e;
      else if (!next) next = e;
    }

    if (entry.date > todayIso) errors.push({ code: 'future' });

    for (const field of ['inv1', 'inv2']) {
      if (previous && entry[field] < previous[field]) {
        errors.push({ code: 'lower', field, other: previous });
      }
      if (next && entry[field] > next[field]) {
        errors.push({ code: 'higher', field, other: next });
      }
    }

    if (errors.length === 0 && previous) {
      const p = period(previous, entry);
      if (p.perDay > MAX_KWH_PER_DAY) warnings.push({ code: 'veryHigh', period: p });
    }
    if (existing) warnings.push({ code: 'replace', other: existing });

    return { errors, warnings, previous };
  }

  // Ny liste med indberetningen tilføjet. En eksisterende på samme dato erstattes.
  function withEntry(entries, entry) {
    return sortEntries(entries.filter((e) => e.date !== entry.date).concat([entry]));
  }

  // Tjekker en hel (sorteret) liste — bruges ved import og gendannelse.
  // Tom liste betyder, at alt er i orden.
  function findProblems(entries) {
    const problems = [];
    entries.forEach((entry, i) => {
      const previous = entries[i - 1];
      if (!isValidDate(entry.date) || !isReading(entry.inv1) || !isReading(entry.inv2)) {
        problems.push({ code: 'invalid', entry });
      } else if (previous && previous.date === entry.date) {
        problems.push({ code: 'duplicate', entry });
      } else if (previous && (entry.inv1 < previous.inv1 || entry.inv2 < previous.inv2)) {
        problems.push({ code: 'lower', entry });
      }
    });
    return problems;
  }

  return {
    MAX_KWH_PER_DAY,
    daysBetween,
    addDays,
    today,
    oneYearEarlier,
    isValidDate,
    isReading,
    reportingYear,
    total,
    sortEntries,
    totalOn,
    yearToDate,
    period,
    imbalance,
    cumulativeByDay,
    monthlyTotals,
    yearTotals,
    latestPeriodComparison,
    checkEntry,
    withEntry,
    findProblems,
  };
})();
