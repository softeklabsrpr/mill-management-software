// Number formatting for the screens (Indian digit grouping: 1,23,456).
import Calc from '../shared/calc.js';

export const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const kg = (n) => fmt(n) + ' kg';
export const rs = (n) => (Number(n) < 0 ? '−₹' + fmt(-n) : '₹' + fmt(n));
export const today = () => Calc.localDate(new Date());

// Enter moves to the next field; on the last field it moves to Save, and Enter on Save saves.
export function enterToNext(e) {
  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
  const t = e.target;
  if (t.tagName !== 'INPUT' || t.type === 'radio') return;
  const items = [...e.currentTarget.querySelectorAll('input, button[type="submit"]')]
    .filter((el) => !el.disabled && el.type !== 'hidden' && el.type !== 'radio' && !el.readOnly);
  const i = items.indexOf(t);
  if (i < 0) return;
  e.preventDefault();
  if (items[i + 1]) items[i + 1].focus();
}
