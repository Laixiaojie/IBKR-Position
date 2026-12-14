<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { language, t } from '../i18n.js';
import { CalendarDays, ChevronLeft, ChevronRight, X } from '../icons.js';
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
const months = computed(() => {
  const formatter = new Intl.DateTimeFormat(language.value, { month: 'short', timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, index) => {
    const value = `${year.value}-${String(index + 1).padStart(2, '0')}`;
    const label = formatter.format(new Date(Date.UTC(year.value, index, 1)));
    return { value, label, disabled: value < bounds.value.min.slice(0, 7) || value > bounds.value.max.slice(0, 7) };
  });
});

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
  await nextTick();
  // Keep touch focus and scroll untouched on iOS. Mouse users should see
  // the whole month; keyboard users should land on the selected day.
  if (event?.detail === 0) {
    (panel.value?.querySelector('.day[aria-pressed="true"]:enabled') || panel.value?.querySelector('.day:enabled'))?.focus();
  } else if (event?.pointerType === 'mouse') {
    panel.value?.scrollIntoView({ block: 'nearest' });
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
        <input class="calendar-year" type="number" :value="year" :min="Number(bounds.min.slice(0, 4))" :max="Number(bounds.max.slice(0, 4))"
          step="1" inputmode="numeric" :aria-label="t('calendarYear')" @change="changeYear" @keydown.enter.prevent="$event.target.blur()">
        <select class="calendar-month" :value="month" :aria-label="t('calendarMonth')" @change="setMonth($event.target.value)">
          <option v-for="item in months" :key="item.value" :value="item.value" :disabled="item.disabled">{{ item.label }}</option>
        </select>
        <button type="button" class="month-arrow" :aria-label="t('nextMonth')" :disabled="month >= bounds.max.slice(0, 7)" @click="moveMonth(1)">
          <ChevronRight aria-hidden="true" />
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
.date-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.date-trigger { display: flex; align-items: center; justify-content: space-between; gap: 5px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.date-trigger svg { width: 17px; color: var(--input-icon); }
.date-trigger[aria-invalid="true"] { border-color: var(--notice); }
.date-calendar { scroll-margin-block: 12px; margin-top: 10px; padding: 6px 10px 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.calendar-caption { display: flex; align-items: center; justify-content: space-between; padding-left: 8px; color: var(--muted); font-size: 13px; }
.calendar-close, .month-arrow { display: grid; place-items: center; flex: 0 0 44px; width: 44px; height: 44px; padding: 0; }
.calendar-close svg, .month-arrow svg { width: 18px; height: 18px; }
.calendar-header { display: flex; align-items: center; gap: 4px; margin-bottom: 6px; }
.calendar-year, .calendar-month { min-width: 0; height: 44px; padding: 0 4px; border: 1px solid var(--input-border); border-radius: 6px; background: var(--surface); font-size: 16px; }
.calendar-year { flex: 1 1 80px; width: 80px; text-align: center; }
.calendar-month { flex: 1 1 72px; width: 72px; }
.calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.weekday { text-align: center; padding: 8px 0; color: var(--muted); font-size: 12px; }
.day, .month-arrow, .calendar-close { border-radius: 7px; }
.day { height: 44px; padding: 0; font: inherit; font-size: 14px; font-variant-numeric: tabular-nums; }
.day:disabled, .month-arrow:disabled { opacity: .3; cursor: not-allowed; }
@media (hover: hover) and (pointer: fine) {
  .day:enabled:hover, .month-arrow:enabled:hover, .calendar-close:hover { background: var(--accent-soft); }
}
.date-range-picker button { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.day[aria-pressed="true"]:enabled { background: var(--button-bg); color: var(--button-ink); }
@media (max-width: 440px) {
  .date-fields { gap: 10px; }
  .date-trigger { font-size: 14px; padding-inline: 9px; }
}
@media (max-width: 355px) { .date-fields { grid-template-columns: 1fr; } }
</style>
