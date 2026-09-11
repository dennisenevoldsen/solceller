// storage.js — gemmer data i browseren og laver sikkerhedskopier.
//
// Safari kan ikke skrive direkte i en fil i iCloud, så data ligger i
// browserens lager (localStorage). Sikkerhedskopier hentes ned som
// JSON-filer, og de samme filer kan indlæses igen. Se "Storage" i CLAUDE.md.

const DataStore = (() => {
  'use strict';

  const KEY = 'solceller-data';

  // Henter gemte data. Kaster en fejl, hvis de ikke kan læses — så vi aldrig
  // kommer til at overskrive ødelagte data med en tom liste.
  function load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      return { version: 1, entries: [], lastBackup: null, changedSinceBackup: false };
    }
    const saved = JSON.parse(raw);
    return {
      version: 1,
      entries: Calc.sortEntries(saved.entries || []),
      lastBackup: saved.lastBackup || null,
      changedSinceBackup: Boolean(saved.changedSinceBackup),
    };
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  // Beder browseren om ikke at slette data, hvis disken bliver fuld
  function requestPersistence() {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
  }

  // Filindhold med én indberetning pr. linje, så filen er nem at læse
  function backupText(entries, todayIso) {
    const lines = entries.map((e) => '  ' + JSON.stringify({ date: e.date, inv1: e.inv1, inv2: e.inv2 }));
    return `{"app": "Solceller", "version": 1, "created": "${todayIso}", "entries": [\n${lines.join(',\n')}\n]}\n`;
  }

  // Henter en sikkerhedskopi ned, fx "solceller-sikkerhedskopi-2026-09-11.json"
  function downloadBackup(entries, todayIso) {
    const fileName = `solceller-sikkerhedskopi-${todayIso}.json`;
    const blob = new Blob([backupText(entries, todayIso)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return fileName;
  }

  // Læser en sikkerhedskopi-fil. Kaster en fejl, hvis det ikke er en sikkerhedskopi.
  function parseBackup(text) {
    const data = JSON.parse(text);
    if (!data || data.app !== 'Solceller' || !Array.isArray(data.entries)) {
      throw new Error('Filen er ikke en sikkerhedskopi fra Solceller');
    }
    const entries = data.entries.map((e) => ({ date: e.date, inv1: e.inv1, inv2: e.inv2 }));
    return Calc.sortEntries(entries);
  }

  return { load, save, requestPersistence, backupText, downloadBackup, parseBackup };
})();
