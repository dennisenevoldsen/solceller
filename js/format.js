// format.js — danske tekster for datoer, tal og år. Bruges af både forside og rapport.

const Format = (() => {
  'use strict';

  const options = (extra) => Object.assign({ timeZone: 'UTC' }, extra);
  const dateFormat = new Intl.DateTimeFormat('da-DK', options({ day: 'numeric', month: 'long', year: 'numeric' }));
  const dayMonthFormat = new Intl.DateTimeFormat('da-DK', options({ day: 'numeric', month: 'long' }));
  const weekdayFormat = new Intl.DateTimeFormat('da-DK', options({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));

  const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli',
    'august', 'september', 'oktober', 'november', 'december'];

  const toDate = (iso) => new Date(iso + 'T00:00:00Z');

  return {
    date: (iso) => dateFormat.format(toDate(iso)),            // "1. september 2026"
    dayMonth: (iso) => dayMonthFormat.format(toDate(iso)),    // "1. september"
    weekday: (iso) => weekdayFormat.format(toDate(iso)),      // "fredag den 11. september 2026"
    monthName: (month) => MONTHS[month - 1],                  // 8 → "august"
    monthShort: (month) => MONTHS[month - 1].slice(0, 3),     // 8 → "aug"
    number: (n) => n.toLocaleString('da-DK', { maximumFractionDigits: 0 }),
    kwh: (n) => Math.round(n).toLocaleString('da-DK') + ' kWh',
    days: (n) => (n === 1 ? '1 dag' : n.toLocaleString('da-DK') + ' dage'),

    // 15,06 → "15 kWh om dagen", 4,33 → "4,3 kWh om dagen"
    perDay: (kwh) => kwh.toLocaleString('da-DK', { maximumFractionDigits: kwh < 10 ? 1 : 0 }) + ' kWh om dagen',

    // Rapporteringsår: 2026 → "2026/27"
    year: (year) => year + '/' + String((year + 1) % 100).padStart(2, '0'),
    yearShort: (year) => String(year % 100).padStart(2, '0') + '/' + String((year + 1) % 100).padStart(2, '0'),
  };
})();
