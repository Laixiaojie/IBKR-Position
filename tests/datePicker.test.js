import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDays, dateDisabled, movePickerDay, pickerBounds, pickerMonth } from '../src/datePicker.js';

// 用同一个周六分别验证起始日和截止日的周末规则。
test('shared picker keeps start weekends selectable and disables end weekends', () => {
  const bounds = { min: '2026-11-01', max: '2026-12-09' };
  assert.equal(dateDisabled('2026-12-05', bounds, false), false);
  assert.equal(dateDisabled('2026-12-05', bounds, true), true);
  assert.equal(dateDisabled('2026-12-06', bounds, true), true);
  assert.equal(dateDisabled('2026-12-07', bounds, true), false);
  assert.equal(dateDisabled('2026-12-10', bounds, false), true);
});

test('opening an out-of-range saved date opens an available month instead of a disabled calendar', () => {
  const end = pickerBounds('end', '2026-12-01', '2026-10-20', '2026-12-09');
  assert.equal(pickerMonth('2026-10-20', end), '2026-12');
  assert.equal(pickerMonth('2027-01-01', end), '2026-12');
  assert.equal(pickerMonth('', end), '2026-12');
  assert.ok(calendarDays('2026-12', end, true).some(day => day && !day.disabled));
  assert.deepEqual(pickerBounds('end', '2027-01-01', '', '2026-12-09'), { min: '2026-12-09', max: '2026-12-09' });
  assert.equal(pickerMonth('bad-date', end), '2026-12');
});

test('both fields enforce chronological boundaries while allowing same-day selection', () => {
  const start = pickerBounds('start', '2026-11-09', '2026-12-08', '2026-12-09');
  const end = pickerBounds('end', '2026-11-09', '2026-12-08', '2026-12-09');
  assert.equal(dateDisabled('2026-12-08', start, false), false);
  assert.equal(dateDisabled('2026-12-09', start, false), true);
  assert.equal(dateDisabled('2026-11-09', end, true), false);
  assert.equal(dateDisabled('2026-11-06', end, true), true);
});

test('calendar aligns Mondays first and handles leap years and month lengths', () => {
  const bounds = { min: '1000-01-01', max: '2026-12-09' };
  // 这个闰月从周四开始，周一到周三应留出三个空格，月末应包含第 29 天。
  const leap = calendarDays('2024-02', bounds, false);
  assert.deepEqual(leap.slice(0, 3), [null, null, null]);
  assert.equal(leap.at(-1).date, '2024-02-29');
  assert.equal(calendarDays('2025-02', bounds, false).at(-1).day, 28);
  assert.equal(dateDisabled('2025-02-29', bounds, false), true);
});

// 跨月和跳过周末可以同时发生，但越过可选边界时焦点必须停在原日期。
test('keyboard navigation crosses months, skips end-date weekends and stops at bounds', () => {
  const bounds = { min: '2026-01-01', max: '2026-12-09' };
  assert.equal(movePickerDay('2026-12-04', 1, bounds, true), '2026-12-07');
  assert.equal(movePickerDay('2026-12-07', -1, bounds, true), '2026-12-04');
  assert.equal(movePickerDay('2026-11-30', 1, bounds, true), '2026-12-01');
  assert.equal(movePickerDay('2026-12-04', 1, bounds, false), '2026-12-05');
  assert.equal(movePickerDay('2026-12-09', 1, bounds, true), '2026-12-09');
  assert.equal(movePickerDay('2026-12-09', -7, bounds, true), '2026-12-02');
});
