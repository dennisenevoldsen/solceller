// app.js — skærmene og knapperne.
// Beregninger ligger i calc.js, lagring i storage.js og CSV-import i import-csv.js.
// Al tekst, brugeren ser, skal være på dansk.

(() => {
  'use strict';

  const NAME = 'Flemming';

  // Påmind om sikkerhedskopi, når der er nye tal og der er gået så mange dage
  const BACKUP_REMINDER_DAYS = 30;

  let data;                   // { version, entries, lastBackup, changedSinceBackup }
  let undoEntries = null;     // listen fra før seneste "Gem", så det kan fortrydes
  let showingReply = false;   // true mens svaret på "Gem" står i beskedfeltet

  const $ = (id) => document.getElementById(id);

  // --- Gammel side? -------------------------------------------------------
  // Dock-appen kan ved opstart vise en gammel gemt udgave af index.html,
  // selvom scripts som denne fil hentes friske. Passer de ikke sammen,
  // genindlæses siden én gang (det henter altid en frisk index.html).
  // Ret PAGE_VERSION her og <meta name="page-version"> i index.html,
  // hver gang index.html ændres. tests/run-tests.js tjekker, at de er ens.
  const PAGE_VERSION = '2026-11-27';
  const RELOAD_KEY = 'solceller-genindlaest';

  function pageIsOutdated() {
    const meta = document.querySelector('meta[name="page-version"]');
    return !meta || meta.content !== PAGE_VERSION;
  }

  // Højst én genindlæsning i minuttet, så den aldrig kan køre i ring
  // (fx uden internet, hvor den gamle side kommer igen).
  function mayReload() {
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last < 60 * 1000) return false;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      return true;
    } catch (err) {
      return false;
    }
  }

  if (pageIsOutdated() && mayReload()) {
    location.reload();
    return;
  }

  // --- Danske formater (se format.js) -------------------------------------

  const formatDate = Format.date;
  const formatDayMonth = Format.dayMonth;
  const formatWeekday = Format.weekday;
  const formatNumber = Format.number;
  const formatKwh = Format.kwh;
  const formatDays = Format.days;
  const formatPerDay = Format.perDay;
  const fieldName = (field) => (field === 'inv1' ? 'Invert 1' : 'Invert 2');

  function greeting(hour) {
    if (hour >= 5 && hour < 10) return 'Godmorgen';
    if (hour >= 10 && hour < 18) return 'Goddag';
    return 'Godaften';
  }

  // I juletiden kan hilsenen være en julehilsen (se christmas.js).
  // Den vælges én gang, når appen åbnes. null = den almindelige hilsen.
  // Julepynten må aldrig kunne stoppe appen (fx hvis browseren har en gammel
  // udgave af christmas.js), så går noget galt, bruges den almindelige hilsen.
  let christmasGreeting = null;
  try {
    christmasGreeting = Christmas.greeting(new Date());
  } catch (err) {
    christmasGreeting = null;
  }

  function greetingText() {
    return `${christmasGreeting || greeting(new Date().getHours())}, ${NAME}`;
  }

  // Tekst fra et indtastningsfelt → helt tal. "49.568" og "49 568" er også ok.
  function parseReading(text) {
    const clean = text.replace(/[\s.]/g, '');
    return /^\d{1,7}$/.test(clean) ? Number(clean) : null;
  }

  // --- Beskeder -----------------------------------------------------------

  // Viser en besked i et felt. kind: 'success' | 'warning' | 'error' | 'info'.
  // button (valgfri): { label, onClick }
  function showIn(box, kind, text, button) {
    // Samme besked står der allerede — lad være med at læse den op igen
    const key = kind + '|' + text;
    if (!box.hidden && box.dataset.key === key) return;
    box.dataset.key = key;
    box.className = 'message ' + kind;
    box.replaceChildren();
    const p = document.createElement('p');
    p.textContent = text;
    box.append(p);
    if (button) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn-secondary';
      b.textContent = button.label;
      b.addEventListener('click', button.onClick);
      box.append(b);
    }
    box.hidden = false;
  }

  // Svar på noget brugeren gjorde på forsiden. Skjuler den faste besked,
  // indtil brugeren begynder at skrive igen.
  function showMessage(kind, text, button) {
    showingReply = true;
    showIn($('message'), kind, text, button);
  }

  const showDataMessage = (kind, text) => showIn($('data-message'), kind, text);

  function clearMessage() {
    if (!showingReply) return;
    showingReply = false;
    for (const id of ['date', 'inv1', 'inv2']) $(id).removeAttribute('aria-invalid');
    renderAlert();
  }

  function showFieldError(fieldId, text) {
    showMessage('error', text);
    $(fieldId).setAttribute('aria-invalid', 'true');
    $(fieldId).focus();
  }

  // Stor bekræftelsesboks. Giver true, hvis der trykkes på "ja"-knappen.
  function confirmBig(text, yesLabel, noLabel) {
    const dialog = $('confirm');
    $('confirm-text').textContent = text;
    $('confirm-yes').textContent = yesLabel;
    $('confirm-no').textContent = noLabel;
    return new Promise((resolve) => {
      const answer = (yes) => {
        $('confirm-yes').onclick = $('confirm-no').onclick = dialog.oncancel = null;
        dialog.close();
        resolve(yes);
      };
      $('confirm-yes').onclick = () => answer(true);
      $('confirm-no').onclick = () => answer(false);
      dialog.oncancel = () => answer(false); // Esc-tasten
      dialog.showModal();
      $('confirm-no').focus();
    });
  }

  // Gemmer data. Giver false og viser en fejl, hvis det ikke lykkes.
  function persist(showError) {
    try {
      DataStore.save(data);
      DataStore.requestPersistence();
      return true;
    } catch (err) {
      showError('error', 'Tallene kunne ikke gemmes. Prøv igen, eller ring til Dennis.');
      return false;
    }
  }

  // --- Forsiden -----------------------------------------------------------

  function render() {
    const entries = data.entries;
    const todayIso = Calc.today();
    const last = entries[entries.length - 1];

    $('greeting').textContent = greetingText();
    $('today-text').textContent = formatWeekday(todayIso);
    $('date').max = todayIso;

    if (!last) {
      for (const id of ['last-date', 'days-since', 'year-total']) $(id).textContent = '–';
      for (const id of ['year-compare', 'inv1-last', 'inv2-last']) $(id).textContent = '';
    } else {
      $('last-date').textContent = formatDate(last.date);
      $('days-since').textContent = formatDays(Math.max(0, Calc.daysBetween(last.date, todayIso)));
      $('inv1-last').textContent = 'Sidst: ' + formatNumber(last.inv1);
      $('inv2-last').textContent = 'Sidst: ' + formatNumber(last.inv2);

      if (Calc.reportingYear(last.date) !== Calc.reportingYear(todayIso)) {
        // Der er ikke indtastet noget siden 1. august
        $('year-total').textContent = '–';
        $('year-compare').textContent = 'Ingen tal siden 1. august';
      } else {
        const thisYear = Calc.yearToDate(entries, last.date);
        const lastYear = Calc.yearToDate(entries, Calc.oneYearEarlier(last.date));
        $('year-total').textContent = thisYear === null ? '–' : formatKwh(thisYear);
        $('year-compare').textContent =
          lastYear === null ? '' : `Sidste år til ${formatDayMonth(last.date)}: ${formatKwh(lastYear)}`;
      }
    }

    renderAlert();
  }

  // Den faste besked: kun én ad gangen, den vigtigste først
  function renderAlert() {
    if (showingReply) return;
    const box = $('message');
    const warning = Calc.imbalance(data.entries);

    if (data.entries.length === 0) {
      showIn(box, 'info', 'Der er ingen tal endnu. Tryk på »Data og sikkerhedskopi« nederst for at indlæse regnearket.');
    } else if (warning) {
      showIn(box, 'warning',
        `Bemærk: Invert ${warning.weak} har lavet meget mindre strøm end Invert ${warning.strong} ` +
        `siden ${formatDayMonth(warning.fromDate)} (${formatKwh(warning.weakKwh)} mod ${formatKwh(warning.strongKwh)}). ` +
        'Tjek om anlægget virker.');
    } else if (backupIsDue()) {
      showIn(box, 'info', 'Husk at gemme en sikkerhedskopi af tallene.',
        { label: 'Gem sikkerhedskopi', onClick: () => saveBackup(showMessage) });
    } else {
      box.hidden = true;
    }
  }

  function backupIsDue() {
    if (!data.changedSinceBackup) return false;
    if (!data.lastBackup) return true;
    return Calc.daysBetween(data.lastBackup, Calc.today()) >= BACKUP_REMINDER_DAYS;
  }

  function errorText(error) {
    if (error.code === 'future') {
      return 'Datoen ligger ude i fremtiden. Vælg dags dato eller en tidligere dato.';
    }
    const other = error.other;
    if (error.code === 'lower') {
      return `${fieldName(error.field)} kan ikke være mindre end sidst. ` +
        `Den ${formatDate(other.date)} var tallet ${formatNumber(other[error.field])}. Tjek tallet.`;
    }
    // 'higher': datoen ligger før en senere indtastning med et mindre tal
    return `${fieldName(error.field)} kan ikke være større end den ${formatDate(other.date)}, ` +
      `hvor tallet var ${formatNumber(other[error.field])}. Tjek tallet og datoen.`;
  }

  async function onSave(event) {
    event.preventDefault();
    clearMessage();

    const date = $('date').value;
    const inv1 = parseReading($('inv1').value);
    const inv2 = parseReading($('inv2').value);
    if (!Calc.isValidDate(date)) return showFieldError('date', 'Vælg en dato.');
    if (inv1 === null) return showFieldError('inv1', 'Skriv tallet fra Invert 1 — kun hele tal.');
    if (inv2 === null) return showFieldError('inv2', 'Skriv tallet fra Invert 2 — kun hele tal.');

    const entry = { date, inv1, inv2 };
    const check = Calc.checkEntry(data.entries, entry, Calc.today());

    if (check.errors.length > 0) {
      const error = check.errors[0];
      return showFieldError(error.field || 'date', errorText(error));
    }

    for (const warning of check.warnings) {
      let ok;
      if (warning.code === 'veryHigh') {
        const p = warning.period;
        ok = await confirmBig(
          `Det giver ${formatKwh(p.kwh)} på ${formatDays(p.days)}. Det er usædvanligt meget ` +
          `(${formatPerDay(p.perDay)}). Er tallene rigtige?`,
          'Ja, gem', 'Nej, ret tallene');
      } else {
        const other = warning.other;
        ok = await confirmBig(
          `Der er allerede tal for den ${formatDate(other.date)}: Invert 1 ${formatNumber(other.inv1)} ` +
          `og Invert 2 ${formatNumber(other.inv2)}. Vil du erstatte dem?`,
          'Ja, erstat', 'Nej');
      }
      if (!ok) return;
    }

    const before = data.entries;
    data.entries = Calc.withEntry(data.entries, entry);
    data.changedSinceBackup = true;
    if (!persist(showMessage)) {
      data.entries = before;
      return;
    }
    undoEntries = before;

    $('inv1').value = '';
    $('inv2').value = '';
    $('date').value = Calc.today();
    document.activeElement.blur(); // så man ikke kommer til at skrive videre i et felt
    render();

    let text = 'Gemt.';
    if (check.previous) {
      const p = Calc.period(check.previous, entry);
      text = `Gemt. Siden ${formatDate(check.previous.date)}: ${formatKwh(p.kwh)} ` +
        `på ${formatDays(p.days)} — ${formatPerDay(p.perDay)}.`;
    }
    showMessage('success', text, { label: 'Fortryd', onClick: () => undoSave(entry) });
  }

  // Fjerner det, der lige er gemt, og sætter tallene tilbage i felterne
  function undoSave(entry) {
    if (!undoEntries) return;
    const current = data.entries;
    data.entries = undoEntries;
    if (!persist(showMessage)) {
      data.entries = current;
      return;
    }
    undoEntries = null;
    $('date').value = entry.date;
    $('inv1').value = entry.inv1;
    $('inv2').value = entry.inv2;
    render();
    showMessage('info', 'Tallene er ikke gemt. Du kan rette dem og trykke Gem igen.');
    $('inv1').focus();
  }

  // --- Data-siden ---------------------------------------------------------

  // name: 'entry' (forsiden), 'data' eller 'report'
  function showScreen(name) {
    $('screen-entry').hidden = name !== 'entry';
    $('screen-data').hidden = name !== 'data';
    $('screen-report').hidden = name !== 'report';
    showingReply = false;
    $('data-message').hidden = true;
    Charts.hideTooltip();
    window.scrollTo(0, 0);
    if (name === 'data') renderData();
    else if (name === 'report') Report.render(data.entries);
    else render();
  }

  function renderData() {
    const entries = data.entries;
    if (entries.length === 0) {
      $('data-summary').textContent = 'Der er ingen tal endnu.';
    } else {
      $('data-summary').textContent =
        `${formatNumber(entries.length)} indtastninger fra ${formatDate(entries[0].date)} ` +
        `til ${formatDate(entries[entries.length - 1].date)}.`;
    }

    let backup = data.lastBackup
      ? `Seneste sikkerhedskopi: ${formatDate(data.lastBackup)}.`
      : 'Der er endnu ikke gemt en sikkerhedskopi.';
    if (data.lastBackup && data.changedSinceBackup) backup += ' Der er nye tal siden da.';
    $('backup-status').textContent = backup;

    $('delete-last').disabled = entries.length === 0;
  }

  function saveBackup(show) {
    if (data.entries.length === 0) {
      show('error', 'Der er ingen tal at gemme.');
      return;
    }
    const todayIso = Calc.today();
    const fileName = DataStore.downloadBackup(data.entries, todayIso);
    data.lastBackup = todayIso;
    data.changedSinceBackup = false;
    if (!persist(show)) return;
    renderAlert();
    if (!$('screen-data').hidden) renderData();
    show('success', `Sikkerhedskopien er gemt som filen »${fileName}«.`);
  }

  // Beskrivelse af fejl i en fil med mange indtastninger
  function problemsText(problems) {
    const dates = problems.slice(0, 3).map((p) => p.entry.date).join(', ');
    return `Filen kan ikke indlæses: ${problems.length} rækker har fejl (fx ${dates}). Ingen data er ændret.`;
  }

  // Erstatter alle data efter bekræftelse. Bruges af både sikkerhedskopi og CSV.
  async function replaceAll(entries, question, changedSinceBackup) {
    let text = question;
    if (data.entries.length > 0) {
      text += ` De nuværende ${formatNumber(data.entries.length)} indtastninger bliver erstattet.`;
    }
    if (!(await confirmBig(text, 'Ja, indlæs', 'Nej'))) return false;

    const before = data.entries;
    data.entries = entries;
    data.changedSinceBackup = changedSinceBackup;
    if (!persist(showDataMessage)) {
      data.entries = before;
      return false;
    }
    undoEntries = null;
    renderData();
    return true;
  }

  const describeRange = (entries) =>
    `${formatNumber(entries.length)} indtastninger fra ${formatDate(entries[0].date)} til ${formatDate(entries[entries.length - 1].date)}`;

  async function onBackupFile() {
    const file = $('backup-file').files[0];
    $('backup-file').value = '';
    if (!file) return;

    let entries;
    try {
      entries = DataStore.parseBackup(await file.text());
    } catch (err) {
      return showDataMessage('error', 'Filen er ikke en sikkerhedskopi fra denne app. Ingen data er ændret.');
    }
    if (entries.length === 0) return showDataMessage('error', 'Sikkerhedskopien er tom. Ingen data er ændret.');
    const problems = Calc.findProblems(entries);
    if (problems.length > 0) return showDataMessage('error', problemsText(problems));

    const done = await replaceAll(entries, `Sikkerhedskopien indeholder ${describeRange(entries)}.`, false);
    if (done) showDataMessage('success', `Sikkerhedskopien er indlæst: ${describeRange(entries)}.`);
  }

  async function onCsvFile() {
    const file = $('csv-file').files[0];
    $('csv-file').value = '';
    if (!file) return;

    let result;
    try {
      result = CsvImport.parse(await file.text());
    } catch (err) {
      return showDataMessage('error', 'Filen kunne ikke læses. Den skal have kolonnerne Dato, Invert 1 og Invert 2.');
    }
    if (result.entries.length === 0) return showDataMessage('error', 'Der blev ikke fundet nogen tal i filen.');
    if (result.problems.length > 0) return showDataMessage('error', problemsText(result.problems));

    let question = `Regnearket indeholder ${describeRange(result.entries)}.`;
    if (result.fixed > 0) question += ` ${result.fixed} kendte tastefejl bliver rettet.`;
    if (result.afterLastDate > 0) {
      question += ` ${result.afterLastDate} rækker efter ${formatDate(result.lastDate)} bliver ikke indlæst.`;
    }
    const done = await replaceAll(result.entries, question, true);
    if (done) {
      showDataMessage('success',
        `Regnearket er indlæst: ${describeRange(result.entries)}. Gem gerne en sikkerhedskopi nu.`);
    }
  }

  async function onDeleteLast() {
    const last = data.entries[data.entries.length - 1];
    if (!last) return;
    const ok = await confirmBig(
      `Vil du slette tallene fra den ${formatDate(last.date)}? ` +
      `(Invert 1: ${formatNumber(last.inv1)}, Invert 2: ${formatNumber(last.inv2)})`,
      'Ja, slet', 'Nej');
    if (!ok) return;

    const before = data.entries;
    data.entries = data.entries.slice(0, -1);
    data.changedSinceBackup = true;
    if (!persist(showDataMessage)) {
      data.entries = before;
      return;
    }
    undoEntries = null;
    renderData();
    showDataMessage('success', `Tallene fra den ${formatDate(last.date)} er slettet.`);
  }

  // --- Opstart ------------------------------------------------------------

  function start() {
    try {
      Christmas.render($('christmas'));
    } catch (err) {
      // Ingen julepynt — resten af appen kører videre
    }

    try {
      data = DataStore.load();
    } catch (err) {
      $('greeting').textContent = greetingText();
      showIn($('message'), 'error', 'De gemte tal kunne ikke læses. Ring til Dennis, før du skriver nye tal ind.');
      $('entry-form').hidden = true;
      $('open-data').hidden = true;
      return;
    }

    $('date').value = Calc.today();
    $('entry-form').addEventListener('submit', onSave);
    for (const id of ['date', 'inv1', 'inv2']) $(id).addEventListener('input', clearMessage);

    // Enter i Invert 1 hopper til Invert 2. Enter i Invert 2 (eller Dato) gemmer.
    for (const id of ['date', 'inv1', 'inv2']) {
      $(id).addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        if (id === 'inv1') $('inv2').focus();
        else $('entry-form').requestSubmit();
      });
    }

    $('open-data').addEventListener('click', () => showScreen('data'));
    $('close-data').addEventListener('click', () => showScreen('entry'));
    $('open-report').addEventListener('click', () => showScreen('report'));
    for (const button of document.querySelectorAll('.close-report')) {
      button.addEventListener('click', () => showScreen('entry'));
    }

    // Diagrammerne tegnes i vinduets bredde, så de tegnes igen, når vinduet ændres
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!$('screen-report').hidden) Report.render(data.entries);
      }, 200);
    });
    $('backup-save').addEventListener('click', () => saveBackup(showDataMessage));
    $('backup-load').addEventListener('click', () => $('backup-file').click());
    $('csv-load').addEventListener('click', () => $('csv-file').click());
    $('backup-file').addEventListener('change', onBackupFile);
    $('csv-file').addEventListener('change', onCsvFile);
    $('delete-last').addEventListener('click', onDeleteLast);

    render();
    $('inv1').focus();

    // Hold hilsen, dags dato og "dage siden" opdateret, hvis appen står åben længe
    let shownDay = Calc.today();
    setInterval(() => {
      const todayIso = Calc.today();
      if (todayIso !== shownDay) {
        if ($('date').value === shownDay) $('date').value = todayIso;
        shownDay = todayIso;
      }
      if (!$('screen-entry').hidden) render();
    }, 60 * 1000);

    // Gør at appen også kan åbne uden internet (virker kun via https)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  start();
})();
