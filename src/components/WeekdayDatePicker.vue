<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import { language, t } from "../i18n.js";

const props = defineProps({ modelValue: String, id: String, min: String, max: String, disabled: Boolean, invalid: Boolean, describedby: String });
const emit = defineEmits(['update:modelValue']);
const root = ref(null), trigger = ref(null), open = ref(false);
const month = ref((props.modelValue || props.max).slice(0, 7));
const weekdays = computed(() => language.value === 'zh' ? ['一', '二', '三', '四', '五', '六', '日'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S']);
const days = computed(() => {
  const [year, mon] = month.value.split('-').map(Number);
  const first = new Date(year, mon - 1, 1);
  const padding = (first.getDay() + 6) % 7;
  const count = new Date(year, mon, 0).getDate();
  return [...Array(padding).fill(null), ...Array.from({ length: count }, (_, index) => {
    const day = index + 1;
    const date = `${month.value}-${String(day).padStart(2, '0')}`;
    const weekday = new Date(year, mon - 1, day).getDay();
    return { date, day, disabled: props.disabled || [0, 6].includes(weekday) || date < props.min || date > props.max };
  })];
});
async function toggle() {
  if (open.value) { close(); return; }
  month.value = (props.modelValue || props.max).slice(0, 7);
  open.value = true;
  await nextTick();
  (root.value.querySelector('.day[aria-pressed="true"]:enabled') || root.value.querySelector('.day:enabled') || root.value.querySelector('.month-input'))?.focus();
}
function close() { open.value = false; trigger.value?.focus(); }
function choose(day) {
  if (day.disabled) return;
  emit('update:modelValue', day.date);
  close();
}
function moveMonth(direction) {
  const [year, mon] = month.value.split('-').map(Number);
  const next = new Date(year, mon - 1 + direction, 1);
  month.value = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}
function changeMonth(event) {
  const value = event.target.value;
  if (/^\d{4}-\d{2}$/.test(value) && value >= props.min.slice(0, 7) && value <= props.max.slice(0, 7)) month.value = value;
  else event.target.value = month.value;
}
function outside(event) { if (!root.value?.contains(event.target)) open.value = false; }
function leave(event) { if (!root.value?.contains(event.relatedTarget)) open.value = false; }
function moveDay(event) {
  const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  if (!(event.key in offsets)) return;
  event.preventDefault();
  const buttons = [...root.value.querySelectorAll('.day')];
  let index = buttons.indexOf(event.target) + offsets[event.key];
  while (index >= 0 && index < buttons.length) {
    if (!buttons[index].disabled) { buttons[index].focus(); return; }
    index += Math.sign(offsets[event.key]);
  }
}
onMounted(() => document.addEventListener('pointerdown', outside));
onUnmounted(() => document.removeEventListener('pointerdown', outside));
</script>

<template>
  <div ref="root" class="weekday-picker" @focusout="leave" @keydown.esc.stop.prevent="close">
    <button :id="id" ref="trigger" type="button" class="date-trigger" :disabled="disabled"
      :aria-expanded="open" :aria-controls="`${id}-calendar`" :aria-invalid="invalid" :aria-describedby="describedby" @click="toggle">
      <span>{{ modelValue || '—' }}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 2v6m8-6v6M4 11h16"/></svg>
    </button>
    <div v-if="open" :id="`${id}-calendar`" class="date-calendar" role="group" :aria-label="t('reportEndDate')">
      <div class="calendar-header">
        <button type="button" :aria-label="t('previousMonth')" :disabled="month <= min.slice(0, 7)" @click="moveMonth(-1)">‹</button>
        <input class="month-input" type="month" :value="month" :min="min.slice(0, 7)" :max="max.slice(0, 7)" :aria-label="t('calendarMonth')" @change="changeMonth">
        <button type="button" :aria-label="t('nextMonth')" :disabled="month >= max.slice(0, 7)" @click="moveMonth(1)">›</button>
      </div>
      <div class="calendar-grid">
        <span v-for="(label, index) in weekdays" :key="`week-${index}`" class="weekday">{{ label }}</span>
        <template v-for="(day, index) in days" :key="day?.date || index">
          <button v-if="day" type="button" class="day" :disabled="day.disabled" :aria-label="day.date" :aria-pressed="day.date === modelValue" @click="choose(day)" @keydown="moveDay">{{ day.day }}</button>
          <span v-else aria-hidden="true"></span>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.weekday-picker { position: relative; }
.date-trigger { display: flex; align-items: center; justify-content: space-between; gap: 3px; width: 100%; min-width: 0; height: 46px; padding: 0 5px; border: 1px solid var(--input-border); border-radius: 3px; background: var(--input-bg); color: var(--dialog-ink); font: inherit; font-size: 13px; font-variant-numeric: tabular-nums; cursor: pointer; }
.date-trigger svg { width: 15px; height: 15px; flex-shrink: 0; }
.date-trigger:disabled { opacity: .5; cursor: default; }
.date-calendar { position: absolute; right: 0; top: calc(100% + 7px); z-index: 5; width: min(294px, calc(100vw - 84px)); padding: 10px; border: 1px solid var(--dialog-line); border-radius: 10px; background: var(--dialog-bg); box-shadow: 0 10px 30px #0002; }
.calendar-header { display: flex; align-items: center; gap: 4px; margin-bottom: 6px; }
.calendar-header button { width: 36px; height: 36px; font-size: 24px; }
.month-input { flex: 1; min-width: 0; height: 36px; border: 0; background: transparent; color: var(--dialog-ink); font: inherit; font-size: 13px; text-align: center; }
.calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; }
.weekday { text-align: center; padding: 6px 0; color: var(--dialog-muted); font-size: 11px; }
.day, .calendar-header button { border: 0; border-radius: 5px; background: transparent; color: var(--dialog-ink); cursor: pointer; }
.day { height: 36px; padding: 0; font: inherit; font-size: 12px; }
.day:disabled, .calendar-header button:disabled { opacity: .28; cursor: not-allowed; }
.day:enabled:hover, .calendar-header button:enabled:hover { background: var(--accent-soft); }
.day[aria-pressed="true"]:enabled { background: var(--button-bg); color: var(--button-ink); }
button:focus-visible, .month-input:focus-visible { outline: 2px solid var(--dialog-accent); outline-offset: 1px; }
:global([data-theme="dark"]) .month-input { color-scheme: dark; }
</style>
