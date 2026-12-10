<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { language, t } from '../i18n.js';
import { calendarDays, movePickerDay, pickerBounds, pickerMonth } from '../datePicker.js';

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
const months = computed(() => Array.from({ length: 12 }, (_, index) => {
  const value = `${year.value}-${String(index + 1).padStart(2, '0')}`;
  return { value, label: new Intl.DateTimeFormat(language.value === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, index, 1))),
    disabled: value < bounds.value.min.slice(0, 7) || value > bounds.value.max.slice(0, 7) };
}));

function close(restoreFocus = true) {
  const field = active.value;
  active.value = '';
  if (restoreFocus && field) root.value?.querySelector(`#report-${field}-date`)?.focus();
}
async function toggle(field, event) {
  if (props.disabled) return;
  if (active.value === field) { close(event?.detail === 0); return; }
  active.value = field;
  month.value = pickerMonth(selected.value, bounds.value);
  // Pointer/touch activation must not change focus or scroll the iOS dialog.
  // Keyboard/assistive activation still moves focus into the calendar.
  if (event?.detail === 0) {
    await nextTick();
    (panel.value?.querySelector('.day[aria-pressed="true"]:enabled') || panel.value?.querySelector('.day:enabled'))?.focus({ preventScroll: true });
  }
}
function choose(day, event) {
  if (!active.value || props.disabled || day.disabled) return;
  emit(active.value === 'start' ? 'update:from' : 'update:to', day.date);
  close(event?.detail === 0);
}
function setMonth(value) {
  month.value = pickerMonth(`${value}-01`, bounds.value);
}
function changeYear(event) {
  const value = Number(event.target.value);
  if (Number.isInteger(value) && value >= Number(bounds.value.min.slice(0, 4)) && value <= Number(bounds.value.max.slice(0, 4))) {
    setMonth(`${value}-${String(monthNumber.value).padStart(2, '0')}`);
  }
  event.target.value = year.value;
}
function moveMonth(offset) {
  const next = new Date(Date.UTC(year.value, monthNumber.value - 1 + offset, 1));
  setMonth(next.toISOString().slice(0, 7));
}
async function moveDay(event, date) {
  const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  if (!(event.key in offsets)) return;
  event.preventDefault();
  const next = movePickerDay(date, offsets[event.key], bounds.value, active.value === 'end');
  month.value = next.slice(0, 7);
  await nextTick();
  panel.value?.querySelector(`[data-date="${next}"]`)?.focus();
}
function outside(event) {
  // Safari can move focus back to the dialog/body during a tap or native picker.
  // Focus is not evidence of an outside click. Only an actual pointer dismisses.
  const inside = event.composedPath?.().includes(root.value) || root.value?.contains(event.target);
  if (active.value && !inside) close(false);
}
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
        <label :id="`report-${field.key}-label`" :for="`report-${field.key}-date`">{{ t(field.label) }}</label>
        <button :id="`report-${field.key}-date`" type="button" class="date-trigger" :disabled="disabled"
          :aria-labelledby="`report-${field.key}-label report-${field.key}-value`"
          :aria-expanded="active === field.key" aria-controls="report-date-calendar" :aria-invalid="invalid" :aria-describedby="describedby"
          @click="toggle(field.key, $event)">
          <span :id="`report-${field.key}-value`">{{ (field.key === 'start' ? from : to) || '—' }}</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 2v6m8-6v6M4 11h16"/></svg>
        </button>
      </div>
    </div>
    <section v-if="active" id="report-date-calendar" ref="panel" class="date-calendar" :aria-label="t(active === 'start' ? 'reportStartDate' : 'reportEndDate')">
      <div class="calendar-caption">
        <span>{{ t(active === 'start' ? 'reportStartDate' : 'reportEndDate') }}</span>
        <button type="button" class="calendar-close" :aria-label="t('closeCalendar')" @click="close($event.detail === 0)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>
        </button>
      </div>
      <div class="calendar-header">
        <button type="button" class="month-arrow" :aria-label="t('previousMonth')" :disabled="month <= bounds.min.slice(0, 7)" @click="moveMonth(-1)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>
        </button>
        <input class="calendar-year" type="number" :value="year" :min="Number(bounds.min.slice(0, 4))" :max="Number(bounds.max.slice(0, 4))"
          step="1" inputmode="numeric" :aria-label="t('calendarYear')" @change="changeYear" @keydown.enter.prevent="$event.target.blur()">
        <select class="calendar-month" :value="month" :aria-label="t('calendarMonth')" @change="setMonth($event.target.value)">
          <option v-for="item in months" :key="item.value" :value="item.value" :disabled="item.disabled">{{ item.label }}</option>
        </select>
        <button type="button" class="month-arrow" :aria-label="t('nextMonth')" :disabled="month >= bounds.max.slice(0, 7)" @click="moveMonth(1)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m10 6 6 6-6 6"/></svg>
        </button>
      </div>
      <div class="calendar-grid">
        <span v-for="(label, index) in weekdays" :key="`week-${index}`" class="weekday">{{ label }}</span>
        <template v-for="(day, index) in days" :key="day?.date || index">
          <button v-if="day" type="button" class="day" :data-date="day.date" :disabled="disabled || day.disabled"
            :aria-label="day.date" :aria-pressed="day.date === selected" @click="choose(day, $event)" @keydown="moveDay($event, day.date)">{{ day.day }}</button>
          <span v-else aria-hidden="true"></span>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.date-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.date-field { display: grid; gap: 6px; min-width: 0; }
.date-field label { color: var(--dialog-muted); font: 600 13px/1.5 "Courier New", "Microsoft YaHei", monospace; }
.date-trigger { display: flex; align-items: center; justify-content: space-between; gap: 5px; width: 100%; min-width: 0; height: 46px; padding: 0 8px; border: 1px solid var(--input-border); border-radius: 3px; background: var(--input-bg); color: var(--dialog-ink); font: inherit; font-size: 14px; font-variant-numeric: tabular-nums; cursor: pointer; }
.date-trigger span { white-space: nowrap; }
.date-trigger svg { width: 16px; height: 16px; flex-shrink: 0; }
.date-trigger[aria-expanded="true"] { border-color: var(--dialog-accent); background: var(--accent-soft); }
.date-trigger[aria-invalid="true"] { border-color: var(--notice); }
.date-trigger:disabled { opacity: .5; cursor: default; }
.date-calendar { margin-top: 12px; padding: 8px; border: 1px solid var(--dialog-line); border-radius: 10px; background: var(--dialog-bg); }
.calendar-caption { display: flex; align-items: center; justify-content: space-between; padding-left: 8px; color: var(--dialog-muted); font-size: 13px; }
.calendar-close, .month-arrow { display: grid; place-items: center; flex: 0 0 44px; width: 44px; height: 44px; padding: 0; }
.calendar-close svg, .month-arrow svg { width: 18px; height: 18px; }
.calendar-header { display: flex; align-items: center; gap: 4px; margin-bottom: 6px; }
.calendar-year, .calendar-month { min-width: 0; height: 44px; padding: 0 4px; border: 1px solid var(--input-border); border-radius: 4px; background: var(--input-bg); color: var(--dialog-ink); font: inherit; font-size: 16px; font-variant-numeric: tabular-nums; }
.calendar-year { flex: 1 1 80px; width: 80px; text-align: center; }
.calendar-month { flex: 1 1 72px; width: 72px; }
.calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.weekday { text-align: center; padding: 8px 0; color: var(--dialog-muted); font-size: 12px; }
.day, .month-arrow, .calendar-close { border: 0; border-radius: 5px; background: transparent; color: var(--dialog-ink); cursor: pointer; }
.day { height: 44px; padding: 0; font: inherit; font-size: 14px; font-variant-numeric: tabular-nums; }
.day:disabled, .month-arrow:disabled { opacity: .3; cursor: not-allowed; }
@media (hover: hover) and (pointer: fine) {
  .day:enabled:hover, .month-arrow:enabled:hover, .calendar-close:hover { background: var(--accent-soft); }
}
.date-range-picker button { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.day[aria-pressed="true"]:enabled { background: var(--button-bg); color: var(--button-ink); }
button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--dialog-accent); outline-offset: 1px; }
:global([data-theme="dark"]) .calendar-year, :global([data-theme="dark"]) .calendar-month { color-scheme: dark; }
@media (max-width: 360px) { .date-fields { grid-template-columns: 1fr; } }
</style>
