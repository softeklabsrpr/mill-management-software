// Number and date formatting for the screens (Indian digit grouping: 1,23,456), and Enter-to-next.
import Calc from './calc.js';

export const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const kg = (n) => fmt(n) + ' kg';
export const rs = (n) => (Number(n) < 0 ? '−₹' + fmt(-n) : '₹' + fmt(n));
export const today = () => Calc.localDate(new Date());
// 2026-12-19 -> "Sat, 19 Dec 2026"
export const dayLabel = (d) => (Calc.isValidDate(d)
  ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
  : d);
// A time -> "19 Dec 2026, 13:01:36"
export const when = (t) => {
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? String(t) : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
};
// 2026-11 -> "November 2026"
export const monthLabel = (ym) => new Date(ym + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

// Enter moves to the next field; on the last field it moves to Save, and Enter on Save saves.
export function enterToNext(form) {
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    const t = e.target;
    if (t.tagName !== 'INPUT' || t.type === 'radio') return;
    const items = [...form.querySelectorAll('input, button[type="submit"]')]
      .filter((el) => !el.disabled && el.type !== 'hidden' && el.type !== 'radio' && !el.readOnly && el.getClientRects().length);
    const i = items.indexOf(t);
    if (i < 0) return;
    e.preventDefault();
    if (items[i + 1]) items[i + 1].focus();
  });
}
