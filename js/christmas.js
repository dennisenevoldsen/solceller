// christmas.js — lidt julehygge ved siden af hilsenen på forsiden.
//
// Hver gang appen åbnes, vises tilfældigt ét af tre: et juletræ med
// blinkende lys, en nisse der vinker, eller en adventskrans.
// Hilsenen kan også blive en julehilsen ("Glædelig 1. advent", "God romjul" …).
// Alt vises kun fra 15. november til og med 6. januar og forsvinder
// derefter af sig selv. Adventskransen tænder ét lys mere hver adventssøndag.
// Datoerne regnes ud hvert år, så der er intet at vedligeholde.

const Christmas = (() => {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;

  // Hvornår pynten vises. JavaScript tæller måneder fra 0, så 10 = november.
  const START_MONTH = 10;
  const START_DAY = 15;
  const LAST_DAY_OF_JANUARY = 6;

  function isSeason(date) {
    if (date.getMonth() === 0) return date.getDate() <= LAST_DAY_OF_JANUARY;
    return date >= new Date(date.getFullYear(), START_MONTH, START_DAY);
  }

  // 4. søndag i advent er den søndag, der falder 18.–24. december.
  // 1. søndag i advent er 21 dage før.
  function firstAdvent(year) {
    const dec24 = new Date(year, 11, 24);
    const fourth = 24 - dec24.getDay(); // getDay(): 0 = søndag
    return new Date(year, 11, fourth - 21);
  }

  // Antal tændte lys i kransen: 0 før 1. advent, derefter 1–4.
  // I januar hører datoen til julen året før.
  function litCandles(date) {
    const year = date.getMonth() === 0 ? date.getFullYear() - 1 : date.getFullYear();
    const start = firstAdvent(year);
    if (date < start) return 0;
    const weeks = Math.floor((date - start) / (7 * DAY_MS)) + 1;
    return Math.min(4, weeks);
  }

  // 1–4 hvis datoen er en søndag i advent, ellers 0.
  function adventSunday(date) {
    const first = firstAdvent(date.getFullYear());
    for (let n = 1; n <= 4; n++) {
      const sunday = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7 * (n - 1));
      if (sunday.getMonth() === date.getMonth() && sunday.getDate() === date.getDate()) return n;
    }
    return 0;
  }

  // --- Julehilsen i stedet for "Goddag" ------------------------------------
  // Bestemte dage har altid deres egen hilsen. Andre dage vælges der
  // tilfældigt, og null betyder den almindelige hilsen (Godmorgen/Goddag/Godaften).
  // Hold hilsnerne korte, så "…, Flemming" kan stå på én linje.

  function greeting(date, random = Math.random) {
    if (!isSeason(date)) return null;

    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();

    // Faste dage
    if (month === 0 && day === 1) return 'Godt nytår';
    if (month === 11 && day >= 24 && day <= 26) return 'Glædelig jul';
    if (month === 11 && day === 31) return 'Godt nytår';
    const sunday = adventSunday(date);
    if (sunday) return `Glædelig ${sunday}. advent`;
    if (month === 11 && day === 23) return 'God lillejuleaften';

    // Andre dage: skifter fra gang til gang
    let options;
    if (month === 0) {
      options = [null, 'Godt nytår'];
    } else if (month === 11 && day >= 27) {
      options = [null, 'God romjul'];
    } else {
      const daysLeft = Math.round((new Date(year, 11, 24) - new Date(year, month, day)) / DAY_MS);
      options = [null, 'Snart er det jul', `${daysLeft} dage til jul`];
      if (litCandles(date) > 0) options.push('God adventstid', 'God juletid');
    }
    return options[Math.floor(random() * options.length)];
  }

  // --- De tre figurer (tegnet som SVG, ingen billedfiler) -----------------

  function tree() {
    const lights = [
      [42, 46, '#f5c542'], [58, 48, '#e03a2f'],
      [36, 68, '#3a7bd5'], [50, 70, '#f5c542'], [64, 68, '#e03a2f'],
      [28, 92, '#e03a2f'], [44, 94, '#3a7bd5'], [60, 92, '#f5c542'], [72, 94, '#e03a2f'],
    ].map(([x, y, color], i) =>
      `<circle class="xmas-light" cx="${x}" cy="${y}" r="4.4" fill="${color}"
               style="animation-delay:${(i * 0.33).toFixed(2)}s"/>`
    ).join('');

    return `<svg viewBox="0 0 100 120" role="img" aria-label="Juletræ med blinkende lys">
      <path d="M50 2 L53.1 9.8 L61.4 10.3 L55 15.6 L57.1 23.7 L50 19.2
               L42.9 23.7 L45.1 15.6 L38.6 10.3 L46.9 9.8 Z" fill="#f5c542"/>
      <rect x="44" y="100" width="12" height="16" rx="2.5" fill="#7a4a21"/>
      <path d="M50 24 L68 56 H32 Z" fill="#2e8b4f"/>
      <path d="M50 42 L76 80 H24 Z" fill="#26753f"/>
      <path d="M50 62 L84 104 H16 Z" fill="#1f6435"/>
      ${lights}
    </svg>`;
  }

  function gnome() {
    return `<svg viewBox="0 0 100 120" role="img" aria-label="Nisse der vinker">
      <path d="M30 94 L70 94 L76 118 H24 Z" fill="#b5231f"/>
      <g class="xmas-arm">
        <path d="M70 92 L86 72" stroke="#b5231f" stroke-width="13"
              stroke-linecap="round" fill="none"/>
        <circle cx="88" cy="68" r="7" fill="#f6f4ef"/>
      </g>
      <path d="M26 56 C26 94 37 110 50 110 C63 110 74 94 74 56 Z" fill="#f6f4ef"/>
      <circle cx="50" cy="66" r="9" fill="#e3a07f"/>
      <path d="M50 6 C63 20 73 38 78 50 H22 C27 38 37 20 50 6 Z" fill="#c1272d"/>
      <rect x="20" y="48" width="60" height="10" rx="5" fill="#f6f4ef"/>
      <circle cx="50" cy="7" r="5" fill="#f6f4ef"/>
    </svg>`;
  }

  function wreath(lit) {
    const candles = [19, 37.5, 56, 74.5].map((x, i) => {
      const flame = i < lit
        ? `<path class="xmas-flame" d="M${x + 4.5} 20 C${x + 9} 26 ${x + 8} 32
             ${x + 4.5} 32 C${x + 1} 32 ${x} 26 ${x + 4.5} 20 Z" fill="#f5a623"
             style="animation-delay:${(i * 0.4).toFixed(1)}s"/>`
        : '';
      return `${flame}
        <rect x="${x}" y="32" width="9" height="34" rx="3" fill="#c1272d"/>
        <rect x="${x + 1.5}" y="34" width="2.4" height="30" rx="1.2" fill="#fff" opacity=".35"/>`;
    }).join('');

    return `<svg viewBox="0 0 100 120" role="img" aria-label="Adventskrans med ${lit} tændte lys">
      ${candles}
      <circle cx="50" cy="83" r="26" fill="none" stroke="#1f6435" stroke-width="19"/>
      <circle cx="50" cy="83" r="26" fill="none" stroke="#2e8b4f" stroke-width="19"
              stroke-dasharray="9 11" stroke-linecap="round"/>
      <circle cx="24" cy="80" r="3.6" fill="#e03a2f"/>
      <circle cx="76" cy="86" r="3.6" fill="#e03a2f"/>
      <circle cx="50" cy="109" r="3.6" fill="#e03a2f"/>
      <circle cx="32" cy="101" r="3.6" fill="#e03a2f"/>
    </svg>`;
  }

  // Viser én tilfældig figur i elementet — eller skjuler det uden for juletiden.
  function render(el, now = new Date()) {
    if (!el) return;
    if (!isSeason(now)) {
      el.hidden = true;
      return;
    }
    const figures = [tree, gnome, () => wreath(litCandles(now))];
    el.innerHTML = figures[Math.floor(Math.random() * figures.length)]();
    el.hidden = false;
  }

  return {
    isSeason,
    firstAdvent,
    litCandles,
    greeting,
    render,
  };
})();
