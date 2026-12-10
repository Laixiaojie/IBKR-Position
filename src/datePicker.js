import { reportDay } from './equityHistory.js';

const earliest = '1000-01-01';
const clamp = (value, min, max) => value < min ? min : value > max ? max : value;

export function pickerBounds(field, from, to, max) {
  if (field === 'start') return { min: earliest, max: clamp(reportDay(to) || max, earliest, max) };
  return { min: clamp(reportDay(from) || earliest, earliest, max), max };
}

export function pickerMonth(value, bounds) {
  return clamp(reportDay(value) || bounds.max, bounds.min, bounds.max).slice(0, 7);
}

export function dateDisabled(date, bounds, weekdaysOnly) {
  if (!reportDay(date) || date < bounds.min || date > bounds.max) return true;
  return weekdaysOnly && [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
}

export function calendarDays(month, bounds, weekdaysOnly) {
  const [year, mon] = month.split('-').map(Number);
  const padding = (new Date(Date.UTC(year, mon - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return [...Array(padding).fill(null), ...Array.from({ length: count }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, '0')}`;
    return { date, day: index + 1, disabled: dateDisabled(date, bounds, weekdaysOnly) };
  })];
}

export function movePickerDay(date, offset, bounds, weekdaysOnly) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + offset);
  let value = next.toISOString().slice(0, 10);
  while (value >= bounds.min && value <= bounds.max) {
    if (!dateDisabled(value, bounds, weekdaysOnly)) return value;
    next.setUTCDate(next.getUTCDate() + Math.sign(offset));
    value = next.toISOString().slice(0, 10);
  }
  return date;
}
