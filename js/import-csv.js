// import-csv.js — engangsimport af det gamle Numbers-regneark (gemt som CSV).
//
// Kun kolonnerne Dato, Invert 1 og Invert 2 bruges — resten regner appen selv ud.
// Kendte tastefejl i regnearket rettes automatisk (se CLAUDE.md).

const CsvImport = (() => {
  'use strict';

  // Tastefejl i regnearket, bekræftet af Dennis. Rettes kun, hvis tallet
  // stadig er det forkerte — så det er ufarligt at importere en rettet fil.
  const FIXES = [
    { date: '2019-10-20', field: 'inv1', wrong: 25661, right: 25561 },
    { date: '2019-10-20', field: 'inv2', wrong: 26132, right: 26232 },
    { date: '2024-08-31', field: 'inv1', wrong: 42569, right: 42659 },
    { date: '2024-09-01', field: 'inv1', wrong: 42579, right: 42669 },
  ];

  // Rækker efter denne dato indlæses ikke. Aflæsningerne 31.08.2026 og
  // 01.09.2026 er sandsynligvis tastet forkert (Invert 1), så importen
  // stopper her, og Flemming taster en ny aflæsning, når appen er i brug.
  const LAST_DATE = '2026-08-15';

  // ' "Samlet  i dette år " ' → 'samlet i dette år'
  function normalizeHeader(name) {
    return name.replace(/"/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  // "08.06.2014" → "2014-06-08". Giver null, hvis det ikke er en gyldig dato.
  function parseDate(text) {
    const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text.replace(/"/g, '').trim());
    if (!match) return null;
    const iso = `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
    return Calc.isValidDate(iso) ? iso : null;
  }

  // "49568", "49.568" eller "49568,00" → 49568. Giver null, hvis feltet er tomt.
  function parseReading(text) {
    const clean = text.replace(/["\s]/g, '').split(',')[0].replace(/\./g, '');
    return /^\d+$/.test(clean) ? Number(clean) : null;
  }

  // Læser CSV-teksten. Kaster en fejl, hvis kolonnerne ikke findes.
  // Returnerer { entries, skipped, afterLastDate, lastDate, fixed, problems }.
  function parse(text) {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/);
    const header = lines[0].split(';').map(normalizeHeader);
    const col = {
      date: header.indexOf('dato'),
      inv1: header.indexOf('invert 1'),
      inv2: header.indexOf('invert 2'),
    };
    if (col.date < 0 || col.inv1 < 0 || col.inv2 < 0) {
      throw new Error('Kolonnerne Dato, Invert 1 og Invert 2 blev ikke fundet');
    }

    let entries = [];
    let skipped = 0;
    let afterLastDate = 0;
    for (const line of lines.slice(1)) {
      if (line.trim() === '') continue;
      const cells = line.split(';');
      const date = parseDate(cells[col.date] || '');
      const inv1 = parseReading(cells[col.inv1] || '');
      const inv2 = parseReading(cells[col.inv2] || '');
      // Rækker uden dato eller aflæsninger springes over
      // (fx en forudfyldt række til næste gang)
      if (!date || inv1 === null || inv2 === null) {
        skipped++;
        continue;
      }
      if (date > LAST_DATE) {
        afterLastDate++;
        continue;
      }
      entries.push({ date, inv1, inv2 });
    }
    entries = Calc.sortEntries(entries);

    let fixed = 0;
    for (const fix of FIXES) {
      const entry = entries.find((e) => e.date === fix.date);
      if (entry && entry[fix.field] === fix.wrong) {
        entry[fix.field] = fix.right;
        fixed++;
      }
    }

    return { entries, skipped, afterLastDate, lastDate: LAST_DATE, fixed, problems: Calc.findProblems(entries) };
  }

  return { parse };
})();
