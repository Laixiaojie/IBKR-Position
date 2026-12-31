<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { language, t } from '../i18n.js';
import { CalendarDays, ChevronLeft, ChevronRight, X } from '../icons.js';
import { calendarDays, movePickerDay, pickerBounds, pickerMonth } from '../datePicker.js';
import SettingsSelect from './SettingsSelect.vue';

const props = defineProps({ from: String, to: String, max: { type: String, required: true }, disabled: Boolean, invalid: Boolean, describedby: String });
const emit = defineEmits(['update:from', 'update:to']);
const root = ref(null), panel = ref(null), active = ref(''), month = ref('');
const fields = [{ key: 'start', label: 'reportStartDate' }, { key: 'end', label: 'reportEndDate' }];
const selected = computed(() => active.value === 'start' ? props.from : props.to);
const bounds = computed(() => pickerBounds(active.value, props.from, props.to, props.max));
const days = computed(() => active.value ? calendarDays(month.value, bounds.value, active.value === 'end') : []);
const year = computed(() => Number(month.value.slice(0, 4)));
const monthNumber = computed(() => Number(month.value.slice(5, 7)));
const weekdays = computed(() => language.value === 'zh' ? ['一', '二', '三', '四', '五', '六', '日'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S']);
const months = computed(() => {
  const formatter = new Intl.DateTimeFormat(language.value, { month: 'short', timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, index) => {
    const value = `${year.value}-${String(index + 1).padStart(2, '0')}`;
    const label = formatter.format(new Date(Date.UTC(year.value, index, 1)));
    return { value, label, disabled: value < bounds.value.min.slice(0, 7) || value > bounds.value.max.slice(0, 7) };
  });
});

// 键盘关闭时把焦点还给原按钮，点击外部关闭时则保留用户刚选中的焦点。
function close(restoreFocus = true) {
  const field = active.value;
  active.value = '';
  if (restoreFocus && field) root.value?.querySelector(`#report-${field}-date`)?.focus();
}

// 起止日期共用一个日历。再次触发同一字段时收起，切换字段时按新的范围定位月份。
async function toggle(field, event) {
  if (props.disabled) return;
  if (active.value === field) { close(event?.detail === 0); return; }
  active.value = field;
  month.value = pickerMonth(selected.value, bounds.value);
  await nextTick();
  // 键盘打开时聚焦所选日期，鼠标打开时滚动到日历；触摸时避免干扰 iOS 的焦点和滚动。
  if (event?.detail === 0) {
    (panel.value?.querySelector('.day[aria-pressed="true"]:enabled') || panel.value?.querySelector('.day:enabled'))?.focus();
  } else if (event?.pointerType === 'mouse') {
    panel.value?.scrollIntoView({ block: 'nearest' });
  }
}

// 只向父组件提交当前字段的日期，另一端保持不变。
function choose(day, event) {
  if (!active.value || props.disabled || day.disabled) return;
  emit(active.value === 'start' ? 'update:from' : 'update:to', day.date);
  close(event?.detail === 0);
}

// 翻页和下拉选择共用月份边界，只改变浏览中的月份，不提交日期。
function setMonth(value) {
  month.value = pickerMonth(`${value}-01`, bounds.value);
}

// 换年时尽量保留月份；输入无效或越界时把控件恢复到实际显示的年份。
function changeYear(event) {
  const value = Number(event.target.value);
  if (Number.isInteger(value) && value >= Number(bounds.value.min.slice(0, 4)) && value <= Number(bounds.value.max.slice(0, 4))) {
    setMonth(`${value}-${String(monthNumber.value).padStart(2, '0')}`);
  }
  event.target.value = year.value;
}

// 从月初计算相邻月份，避免从 31 日翻页时跳过较短的月份。
function moveMonth(offset) {
  const next = new Date(Date.UTC(year.value, monthNumber.value - 1 + offset, 1));
  setMonth(next.toISOString().slice(0, 7));
}

// 左右按日、上下按周移动焦点。跨月时先渲染目标月，再查找对应的日期按钮。
async function moveDay(event, date) {
  const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  if (!(event.key in offsets)) return;
  event.preventDefault();
  const next = movePickerDay(date, offsets[event.key], bounds.value, active.value === 'end');
  month.value = next.slice(0, 7);
  await nextTick();
  panel.value?.querySelector(`[data-date="${next}"]`)?.focus();
}

// 只用实际的指针位置判断是否点到了组件外，切换月份时的焦点转移不收起日历。
function outside(event) {
  const inside = event.composedPath?.().includes(root.value) || root.value?.contains(event.target);
  if (active.value && !inside) close(false);
}

// 父组件修改日期范围时，把仍在浏览的月份限制在新的范围内。
watch(() => [props.from, props.to, props.max], () => {
  if (active.value) setMonth(month.value);
});
watch(() => props.disabled, value => { if (value) close(false); });
onMounted(() => {
  document.addEventListener('pointerdown', outside);
});
onUnmounted(() => {
  document.removeEventListener('pointerdown', outside);
});
</script>

<template>
  <div ref="root" class="date-range-picker" @keydown.esc="active && ($event.stopPropagation(), $event.preventDefault(), close())">
    <div class="date-fields">
      <div v-for="field in fields" :key="field.key" class="date-field">
        <label class="form-label" :id="`report-${field.key}-label`" :for="`report-${field.key}-date`">{{ t(field.label) }}</label>
        <button :id="`report-${field.key}-date`" type="button" class="date-trigger form-input" :disabled="disabled"
          :aria-labelledby="`report-${field.key}-label report-${field.key}-value`"
          :aria-expanded="active === field.key" aria-controls="report-date-calendar" :aria-invalid="invalid" :aria-describedby="describedby"
          @click="toggle(field.key, $event)">
          <span :id="`report-${field.key}-value`">{{ (field.key === 'start' ? from : to) || '—' }}</span>
          <CalendarDays aria-hidden="true" />
        </button>
      </div>
    </div>
    <section v-if="active" id="report-date-calendar" ref="panel" class="date-calendar" :aria-label="t(active === 'start' ? 'reportStartDate' : 'reportEndDate')">
      <div class="calendar-caption">
        <span>{{ t(active === 'start' ? 'reportStartDate' : 'reportEndDate') }}</span>
        <button type="button" class="calendar-close" :aria-label="t('closeCalendar')" @click="close($event.detail === 0)">
          <X aria-hidden="true" />
        </button>
      </div>
      <div class="calendar-header">
        <button type="button" class="month-arrow" :aria-label="t('previousMonth')" :disabled="month <= bounds.min.slice(0, 7)" @click="moveMonth(-1)">
          <ChevronLeft aria-hidden="true" />
        </button>
        <input class="form-input calendar-year" type="number" :value="year" :min="Number(bounds.min.slice(0, 4))" :max="Number(bounds.max.slice(0, 4))"
          step="1" inputmode="numeric" :aria-label="t('calendarYear')" @change="changeYear" @keydown.enter.prevent="$event.target.blur()">
        <SettingsSelect :model-value="month" :options="months" :aria-label="t('calendarMonth')" @update:model-value="setMonth" />
        <button type="button" class="month-arrow" :aria-label="t('nextMonth')" :disabled="month >= bounds.max.slice(0, 7)" @click="moveMonth(1)">
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
      <div class="calendar-grid">
        <span v-for="(label, index) in weekdays" :key="`week-${index}`" class="weekday">{{ label }}</span>
        <template v-for="(day, index) in days" :key="day?.date || index">
          <button v-if="day" type="button" class="day" :data-date="day.date" :disabled="disabled || day.disabled"
            :class="{ 'in-range': day.date >= from && day.date <= to, 'range-start': day.date === from, 'range-end': day.date === to }"
            :aria-label="day.date" :aria-pressed="day.date === selected" @click="choose(day, $event)" @keydown="moveDay($event, day.date)">
            <span>{{ day.day }}</span>
          </button>
          <span v-else aria-hidden="true"></span>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.date-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.date-trigger { display: flex; align-items: center; justify-content: space-between; gap: 5px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.date-trigger svg { width: 17px; color: var(--input-icon); }
.date-trigger[aria-invalid="true"] { border-color: var(--notice); }
.date-calendar {
  scroll-margin-block: 12px;
  margin-top: 10px;
  padding: 4px 10px 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--menu-shadow);
  animation: calendar-in .18s ease-out;
}
@keyframes calendar-in { from { opacity: 0; transform: translateY(-4px); } }
.date-trigger[aria-expanded="true"] svg { color: var(--text); }
.calendar-caption { display: flex; align-items: center; justify-content: space-between; padding-left: 8px; color: var(--muted); font-size: 13px; }
.calendar-close, .month-arrow { display: grid; place-items: center; flex: 0 0 44px; width: 44px; height: 44px; padding: 0; }
.calendar-close svg, .month-arrow svg { width: 18px; height: 18px; }
.calendar-header { display: grid; grid-template-columns: 44px repeat(2, minmax(0, 1fr)) 44px; align-items: center; gap: 6px; margin-bottom: 6px; }
.calendar-header :deep(.form-input) { height: 44px; font-size: 16px; }
.calendar-year { padding-inline: 4px; text-align: center; }
.calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.weekday { text-align: center; padding: 8px 0; color: var(--muted); font-size: 12px; }
.month-arrow, .calendar-close { border-radius: 8px; }
.day { display: grid; place-items: center; position: relative; height: 44px; font-variant-numeric: tabular-nums; }
.day span { display: grid; place-items: center; width: min(34px, 100%); aspect-ratio: 1; border-radius: 50%; transition: background-color .15s; }
.day.in-range::before { content: ''; position: absolute; inset: 5px 0; background: var(--accent-soft); }
.day:is(:nth-child(7n+1), [data-date$="-01"])::before { border-radius: 17px 0 0 17px; }
.day:is(:nth-child(7n), :last-child)::before { border-top-right-radius: 17px; border-bottom-right-radius: 17px; }
.day.range-start::before { left: 50%; }
.day.range-end::before { right: 50%; }
.day.in-range span { position: relative; }
.day:is(.range-start, .range-end) span { box-shadow: inset 0 0 0 1px var(--input-icon); background: var(--surface); }
.day:disabled { opacity: 1; cursor: not-allowed; }
.day:disabled span, .month-arrow:disabled { opacity: .35; }
@media (hover: hover) and (pointer: fine) {
  .day:enabled:hover span, .month-arrow:enabled:hover, .calendar-close:enabled:hover { background: var(--accent-soft); }
  .day.in-range:enabled:hover span { background: var(--input-border); }
}
.date-range-picker button { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.day[aria-pressed="true"]:enabled span, .day.in-range[aria-pressed="true"]:enabled:hover span {
  color: var(--button-ink);
  background: var(--button-bg);
  box-shadow: none;
}
@media (max-width: 440px) {
  .date-fields { gap: 10px; }
  .date-trigger { font-size: 14px; padding-inline: 9px; }
}
@media (max-width: 380px) {
  .calendar-header { gap: 3px; }
  .calendar-header :deep(.select-trigger) { gap: 2px; padding-inline: 6px; }
}
@media (max-width: 355px) { .date-fields { grid-template-columns: 1fr; } }
</style>
