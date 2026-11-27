// Tests af beregninger og CSV-import. Kør fra projektmappen med:
//   node tests/run-tests.js
// Hvis Solcelle-data.csv ligger i mappen, testes importen også mod de rigtige data.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Indlæs app-filerne på samme måde som browseren gør
const root = path.join(__dirname, '..');
const context = vm.createContext({ console });
for (const file of ['js/calc.js', 'js/import-csv.js', 'js/christmas.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
}
const { Calc, CsvImport, Christmas } = vm.runInContext('({ Calc, CsvImport, Christmas })', context);

let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log('ok   ' + name);
  } catch (err) {
    failed++;
    console.log('FEJL ' + name + '\n     ' + err.message);
  }
}

const e = (date, inv1, inv2) => ({ date, inv1, inv2 });

// --- Datoer og rapporteringsår ---------------------------------------------

test('dage mellem datoer, også hen over sommertid', () => {
  assert.equal(Calc.daysBetween('2026-03-01', '2026-04-01'), 31);
  assert.equal(Calc.daysBetween('2026-10-20', '2026-10-30'), 10);
});

test('rapporteringsår starter 1. august', () => {
  assert.equal(Calc.reportingYear('2026-07-31'), 2025);
  assert.equal(Calc.reportingYear('2026-08-01'), 2026);
});

test('et år før — 29. februar bliver 28. februar', () => {
  assert.equal(Calc.oneYearEarlier('2026-09-01'), '2025-09-01');
  assert.equal(Calc.oneYearEarlier('2024-02-29'), '2023-02-28');
});

// --- Beregninger ------------------------------------------------------------

const sample = [e('2025-07-31', 100, 100), e('2025-08-10', 150, 150), e('2025-08-30', 250, 250)];

test('målerstand mellem to indtastninger fordeles jævnt', () => {
  assert.equal(Calc.totalOn(sample, '2025-08-20'), 400);
  assert.equal(Calc.totalOn(sample, '2025-07-01'), null);
});

test('år til dato regnes fra 31. juli', () => {
  assert.equal(Calc.yearToDate(sample, '2025-08-30'), 300);
  assert.equal(Calc.yearToDate(sample, '2025-07-31'), null); // intet nulpunkt for 2024/25
});

test('ingen advarsel når inverterne er ens', () => {
  assert.equal(Calc.imbalance(sample), null);
});

test('advarsel når den ene inverter leverer for lidt', () => {
  const list = [e('2026-08-01', 1000, 1000), e('2026-09-01', 1010, 1200)];
  const w = Calc.imbalance(list);
  assert.equal(w.weak, 1);
  assert.equal(w.weakKwh, 10);
});

test('ingen advarsel ved lav vinterproduktion', () => {
  const list = [e('2026-12-01', 1000, 1000), e('2027-01-01', 1020, 1060)];
  assert.equal(Calc.imbalance(list), null);
});

// --- Kontrol af nye tal -----------------------------------------------------

test('tal mindre end sidst afvises', () => {
  const r = Calc.checkEntry(sample, e('2025-09-05', 240, 260), '2025-09-10');
  assert.equal(r.errors[0].code, 'lower');
  assert.equal(r.errors[0].field, 'inv1');
});

test('dato i fremtiden afvises', () => {
  const r = Calc.checkEntry(sample, e('2025-09-11', 260, 260), '2025-09-10');
  assert.equal(r.errors[0].code, 'future');
});

test('meget høj produktion skal bekræftes', () => {
  const r = Calc.checkEntry(sample, e('2025-08-31', 300, 300), '2025-09-10'); // 100 kWh på én dag
  assert.equal(r.errors.length, 0);
  assert.equal(r.warnings[0].code, 'veryHigh');
});

test('samme dato skal bekræftes og erstatter', () => {
  const r = Calc.checkEntry(sample, e('2025-08-30', 255, 255), '2025-09-10');
  assert.equal(r.warnings[0].code, 'replace');
  assert.equal(Calc.withEntry(sample, e('2025-08-30', 255, 255)).length, 3);
});

test('tilbagedateret tal skal passe mellem naboerne', () => {
  const r = Calc.checkEntry(sample, e('2025-08-20', 300, 200), '2025-09-10');
  assert.equal(r.errors[0].code, 'higher');
});

// --- CSV-import ---------------------------------------------------------------

test('CSV med danske formater og tomme rækker', () => {
  const csv = 'Dato;Døgn ;Invert 1;Invert 2;Samlet  i dette år aug-aug\r\n' +
    '31.07.2025;1d;100;100;7354,00\r\n01.08.2025;1d;120;121;38,00\r\n16.09.2026;15d;;;\r\n;;;;\r\n';
  const r = CsvImport.parse(csv);
  assert.equal(r.entries.length, 2);
  assert.equal(r.skipped, 2);
  assert.equal(JSON.stringify(r.entries[1]), JSON.stringify(e('2025-08-01', 120, 121)));
});

// --- Julepynt -----------------------------------------------------------------

const d = (y, m, day) => new Date(y, m - 1, day); // m: 1 = januar
const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-` +
  String(date.getDate()).padStart(2, '0');

test('1. søndag i advent, også når 24. december er en søndag', () => {
  assert.equal(iso(Christmas.firstAdvent(2022)), '2022-11-27');
  assert.equal(iso(Christmas.firstAdvent(2026)), '2026-11-29');
  assert.equal(iso(Christmas.firstAdvent(2027)), '2027-11-28');
  assert.equal(iso(Christmas.firstAdvent(2028)), '2028-12-03'); // 24.12.2028 er en søndag
});

test('adventskransen tænder ét lys mere hver søndag', () => {
  assert.equal(Christmas.litCandles(d(2026, 11, 28)), 0);
  assert.equal(Christmas.litCandles(d(2026, 11, 29)), 1);
  assert.equal(Christmas.litCandles(d(2026, 12, 5)), 1);
  assert.equal(Christmas.litCandles(d(2026, 12, 6)), 2);
  assert.equal(Christmas.litCandles(d(2026, 12, 13)), 3);
  assert.equal(Christmas.litCandles(d(2026, 12, 20)), 4);
  assert.equal(Christmas.litCandles(d(2027, 1, 3)), 4); // januar hører til julen før
});

test('julepynt vises fra 15. november til og med 6. januar', () => {
  assert.equal(Christmas.isSeason(d(2026, 11, 14)), false);
  assert.equal(Christmas.isSeason(d(2026, 11, 15)), true);
  assert.equal(Christmas.isSeason(d(2026, 12, 31)), true);
  assert.equal(Christmas.isSeason(d(2027, 1, 6)), true);
  assert.equal(Christmas.isSeason(d(2027, 1, 7)), false);
  assert.equal(Christmas.isSeason(d(2027, 7, 1)), false);
});

const first = () => 0;     // vælger den første mulighed (almindelig hilsen)
const last = () => 0.999;  // vælger den sidste mulighed

test('julehilsen på faste dage', () => {
  assert.equal(Christmas.greeting(d(2026, 11, 29), last), 'Glædelig 1. advent');
  assert.equal(Christmas.greeting(d(2026, 12, 20), last), 'Glædelig 4. advent');
  assert.equal(Christmas.greeting(d(2026, 12, 23), last), 'God lillejuleaften');
  assert.equal(Christmas.greeting(d(2026, 12, 24), last), 'Glædelig jul');
  assert.equal(Christmas.greeting(d(2026, 12, 26), last), 'Glædelig jul');
  assert.equal(Christmas.greeting(d(2026, 12, 31), last), 'Godt nytår');
  assert.equal(Christmas.greeting(d(2027, 1, 1), last), 'Godt nytår');
  assert.equal(Christmas.greeting(d(2029, 12, 23), last), 'Glædelig 4. advent'); // 4. advent på lillejuleaften
});

test('julehilsen skifter andre dage, og almindelig hilsen er stadig med', () => {
  assert.equal(Christmas.greeting(d(2026, 12, 10), first), null);
  assert.equal(Christmas.greeting(d(2026, 12, 10), () => 0.5), '14 dage til jul');
  assert.equal(Christmas.greeting(d(2026, 11, 27), last), '27 dage til jul'); // før 1. advent
  assert.equal(Christmas.greeting(d(2026, 12, 10), last), 'God juletid');
  assert.equal(Christmas.greeting(d(2026, 12, 27), last), 'God romjul'); // søndag, men ikke advent
  assert.equal(Christmas.greeting(d(2027, 1, 4), last), 'Godt nytår');
  assert.equal(Christmas.greeting(d(2027, 7, 1), last), null); // uden for juletiden
});

// --- Sideversion ----------------------------------------------------------------

test('index.html og app.js har samme sideversion', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  const inHtml = html.match(/<meta name="page-version" content="([^"]+)">/);
  const inJs = js.match(/const PAGE_VERSION = '([^']+)';/);
  assert.ok(inHtml && inJs, 'sideversionen skal stå i både index.html og js/app.js');
  assert.equal(inHtml[1], inJs[1]);
});

const csvPath = path.join(root, 'Solcelle-data.csv');
if (fs.existsSync(csvPath)) {
  const r = CsvImport.parse(fs.readFileSync(csvPath, 'utf8'));
  const list = r.entries;

  test('rigtige data: 806 indtastninger til 15.08.2026, 4 rettelser, ingen fejl', () => {
    assert.equal(list.length, 806);
    assert.equal(list[list.length - 1].date, '2026-08-15');
    assert.equal(r.afterLastDate, 2);
    assert.equal(r.fixed, 4);
    assert.equal(r.skipped, 2);
    assert.equal(r.problems.length, 0);
  });

  test('rigtige data: årstotaler passer med regnearket', () => {
    assert.equal(Calc.yearToDate(list, '2015-07-31'), 7048);
    assert.equal(Calc.yearToDate(list, '2024-07-31'), 6500);
    assert.equal(Calc.yearToDate(list, '2026-07-31'), 7317);
  });

  test('rigtige data: i år 596 kWh mod 490 kWh sidste år (til 15. august)', () => {
    assert.equal(Calc.yearToDate(list, '2026-08-15'), 596);
    assert.equal(Calc.yearToDate(list, '2025-08-15'), 490);
  });

  test('rigtige data: ingen inverter-advarsel til og med 15.08.2026', () => {
    assert.equal(Calc.imbalance(list), null);
  });

  test('rapport: hele år fra 2014/15 til 2025/26', () => {
    const totals = Calc.yearTotals(list);
    assert.equal(totals.length, 12);
    assert.equal(totals[0].year, 2014);
    assert.equal(totals[0].kwh, 7048);
    assert.equal(totals[11].kwh, 7317);
    // Summen af månederne giver årets total
    const months = Calc.monthlyTotals(list, 2024);
    assert.equal(months.reduce((sum, m) => sum + m.kwh, 0), 7354);
  });

  test('rapport: måneder i indeværende år er ufærdige efter 15. august', () => {
    const months = Calc.monthlyTotals(list, 2026);
    assert.equal(months[0].kwh, 596);
    assert.equal(months[0].partial, true);
    assert.equal(months[1].kwh, null);
  });

  test('rapport: dag for dag i år og sidste år', () => {
    const thisYear = Calc.cumulativeByDay(list, 2026);
    assert.equal(thisYear.length, 365);
    assert.equal(thisYear[14], 596); // 15. august
    assert.equal(thisYear[15], null);
    assert.equal(Calc.cumulativeByDay(list, 2025)[364], 7317);
    assert.equal(Calc.cumulativeByDay(list, 2013), null); // intet nulpunkt
  });

  test('rapport: seneste periode mod samme dage sidste år', () => {
    const r = Calc.latestPeriodComparison(list);
    assert.equal(r.from, '2026-08-01');
    assert.equal(r.current.kwh, 561);
    assert.equal(r.lastYear.kwh, 452);
    assert.equal(r.lastYear.days, 14);
  });
} else {
  console.log('(Solcelle-data.csv findes ikke — test af rigtige data springes over)');
}

console.log(failed === 0 ? '\nAlle tests ok.' : `\n${failed} test(s) fejlede.`);
process.exitCode = failed === 0 ? 0 : 1;
