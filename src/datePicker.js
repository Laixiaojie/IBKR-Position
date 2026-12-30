import { reportDay } from './equityHistory.js';

const earliest = '1000-01-01';
// 日期统一为补零的 YYYY-MM-DD 后，字符串顺序就是日期顺序。
const clamp = (value, min, max) => value < min ? min : value > max ? max : value;

// 起始日不能晚于截止日，截止日不能早于起始日；两端都允许选同一天。
export function pickerBounds(field, from, to, max) {
  if (field === 'start') return { min: earliest, max: clamp(reportDay(to) || max, earliest, max) };
  return { min: clamp(reportDay(from) || earliest, earliest, max), max };
}

// 将已选日期限制在可选范围后再取月份；没有有效日期时打开最晚可选月。
export function pickerMonth(value, bounds) {
  return clamp(reportDay(value) || bounds.max, bounds.min, bounds.max).slice(0, 7);
}

// 日历绘制和键盘导航共用禁用规则，只有截止日需要跳过周末。
export function dateDisabled(date, bounds, weekdaysOnly) {
  if (!reportDay(date) || date < bounds.min || date > bounds.max) return true;
  return weekdaysOnly && [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
}

// 生成指定月份的日历格。每周从周一开始，月初之前的空格用 null 占位。
export function calendarDays(month, bounds, weekdaysOnly) {
  const [year, mon] = month.split('-').map(Number);
  const padding = (new Date(Date.UTC(year, mon - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return [...Array(padding).fill(null), ...Array.from({ length: count }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, '0')}`;
    return { date, day: index + 1, disabled: dateDisabled(date, bounds, weekdaysOnly) };
  })];
}

// 先按方向键偏移一天或一周，落在禁用日时再沿原方向逐日查找，越界则留在原日。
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
