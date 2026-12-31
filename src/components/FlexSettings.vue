<script setup>
import { computed, onMounted, ref } from "vue";
import { t, language, toggleLanguage } from "../i18n.js";
import { flexDateRange } from "../flexClient.js";
import { HISTORY_LIMIT, MIN_TREND_DAYS, reportDay } from "../equityHistory.js";
import { overviewPalettes } from "../overviewPalette.js";
import { ArrowRight, ArrowRightLeft, Eye, EyeOff, Globe, Hash, Info, KeyRound, LockKeyhole, X } from "../icons.js";
import DateRangePicker from "./DateRangePicker.vue";

const props = defineProps({ saved: Object, costRate: [String, Number], trendDays: Number, overviewPalette: String, editing: Boolean, error: String });
const emit = defineEmits(["submit", "close"]);
const dialog = ref(null);
const visible = ref(false);
const rate = ref(props.costRate);
const days = ref(props.trendDays);
const daysLabel = computed(() => `${days.value} ${t('days')}`);
const paletteMode = ref(overviewPalettes.fixed.includes(props.overviewPalette) ? 'fixed' : 'auto');
const paletteDraft = ref({ auto: 'redUp', fixed: 'red', [paletteMode.value]: props.overviewPalette });
const defaults = flexDateRange();
const maxEndDate = reportDay(defaults.toDate);
const toDate = props.saved.toDate || maxEndDate;

// 优先沿用已存的起始日；缺失时从已选截止日推算，旧截止日失效则回退到默认区间的起点。
function initialStart() {
  if (props.saved.fromDate) return props.saved.fromDate;
  try { return reportDay(flexDateRange(new Date(), toDate).fromDate); }
  catch { return reportDay(defaults.fromDate); }
}
const form = ref({ ...props.saved, fromDate: initialStart(), toDate });
// 与实际提交请求共用日期校验，确保表单能提前提示区间过长等错误。
const dateError = computed(() => {
  try { flexDateRange(new Date(), form.value.toDate, form.value.fromDate); return ""; }
  catch (cause) { return t(cause.code); }
});
const canSave = computed(() => form.value.token && form.value.queryId && !dateError.value);
const tokenAction = computed(() => t(visible.value ? "conceal" : "reveal"));
onMounted(() => dialog.value.showModal());
</script>

<template>
  <dialog ref="dialog" class="access-page" aria-labelledby="access-title" @cancel.prevent="emit('close')">
    <header class="access-brand">
      <span class="wordmark">{{ t('title') }}</span>
      <button type="button" class="icon-button dialog-language" @click="toggleLanguage">
        <Globe aria-hidden="true" />{{ language === 'zh' ? 'English' : '中文' }}
      </button>
      <button type="button" class="icon-button close-button" :aria-label="t('close')" :title="t('close')" @click="emit('close')">
        <X aria-hidden="true" />
      </button>
    </header>
    <h1 id="access-title" tabindex="-1" autofocus>{{ t(editing ? 'account' : 'loginTitle') }}</h1>
    <p class="access-note">{{ t('accountNote') }}</p>
    <form @submit.prevent="canSave && emit('submit', form, rate, days, paletteDraft[paletteMode])">
      <div>
        <label class="form-label" for="flex-token">Flex Token</label>
        <div class="field">
          <KeyRound aria-hidden="true" />
          <input id="flex-token" v-model.trim="form.token" class="form-input" :type="visible ? 'text' : 'password'"
            required autocomplete="off" spellcheck="false" :placeholder="t('tokenPlaceholder')">
          <button type="button" class="icon-button" :aria-pressed="visible" :aria-label="tokenAction" :title="tokenAction" @click="visible = !visible">
            <EyeOff v-if="visible" aria-hidden="true" /><Eye v-else aria-hidden="true" />
          </button>
        </div>
      </div>
      <div>
        <label class="form-label" for="flex-query">Query ID</label>
        <div class="field">
          <Hash aria-hidden="true" />
          <input id="flex-query" v-model.trim="form.queryId" class="form-input" required inputmode="numeric"
            autocomplete="off" :placeholder="t('queryPlaceholder')">
        </div>
      </div>
      <div>
        <DateRangePicker v-model:from="form.fromDate" v-model:to="form.toDate" :max="maxEndDate"
          :invalid="Boolean(dateError)" :describedby="dateError ? 'report-date-error' : 'report-date-note'" />
        <p id="report-date-note" class="field-note"><Info aria-hidden="true" />{{ t('reportDateNote') }}</p>
        <p v-if="dateError" id="report-date-error" class="message" role="alert">{{ dateError }}</p>
      </div>
      <div>
        <label class="form-label" for="cost-rate">{{ t('costFx') }}</label>
        <div class="field">
          <ArrowRightLeft aria-hidden="true" />
          <input id="cost-rate" v-model="rate" class="form-input" type="number" min="0.0001" step="any"
            aria-describedby="cost-unit" inputmode="decimal" required>
          <span id="cost-unit">USD / CNY</span>
        </div>
      </div>
      <div>
        <div class="trend-heading">
          <label class="form-label" for="trend-days">{{ t('trendDays') }}</label>
          <output for="trend-days">{{ daysLabel }}</output>
        </div>
        <div class="trend-range">
          <span aria-hidden="true">{{ MIN_TREND_DAYS }}</span>
          <input id="trend-days" v-model.number="days" type="range" :min="MIN_TREND_DAYS" :max="HISTORY_LIMIT"
            step="1" :aria-valuetext="daysLabel">
          <span aria-hidden="true">{{ HISTORY_LIMIT }}</span>
        </div>
      </div>
      <div>
        <div class="trend-heading palette-heading">
          <label class="form-label" for="overview-palette">{{ t('overviewPalette') }}</label>
          <div class="palette-mode" role="group" :aria-label="t('overviewPalette')">
            <button v-for="(_, mode) in overviewPalettes" :key="mode" type="button"
              :aria-pressed="paletteMode === mode" @click="paletteMode = mode">{{ t(`palette.${mode}`) }}</button>
          </div>
        </div>
        <div class="field">
          <span class="palette-swatch" :data-palette="paletteDraft[paletteMode]" aria-hidden="true"></span>
          <select id="overview-palette" class="form-input" v-model="paletteDraft[paletteMode]">
            <option v-for="choice in overviewPalettes[paletteMode]" :key="choice" :value="choice">{{ t(`palette.${choice}`) }}</option>
          </select>
        </div>
      </div>
      <p v-if="error" role="alert" class="message">{{ error }}</p>
      <button type="submit" class="primary" :disabled="!canSave">
        {{ t('save') }}<ArrowRight aria-hidden="true" />
      </button>
    </form>
    <p class="field-note history-note"><LockKeyhole aria-hidden="true" />{{ t('localHistoryNote') }}</p>
  </dialog>
</template>

<style scoped>
.access-page {
  width: min(510px, 100% - 32px);
  max-width: none;
  max-height: calc(100dvh - 32px);
  padding: 22px 36px 26px;
  margin: auto;
  border: 1px solid var(--panel);
  border-radius: 16px;
  background: var(--panel);
  color: var(--text);
  box-shadow: var(--shadow);
  overflow-y: auto;
  overscroll-behavior: contain;
  font-size: 14px;
  animation: reveal .25s ease-out;
}
@keyframes reveal { from { opacity: .6; transform: translateY(5px); } }
.access-brand {
  display: flex;
  align-items: center;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line);
}
.dialog-language { margin-left: auto; padding-inline: 9px; font-weight: 500; }
.dialog-language .lucide { width: 16px; }
.close-button { margin: 0 -12px 0 5px; }
.close-button .lucide { width: 21px; height: 21px; }
h1 { margin: 22px 0 6px; font-size: 26px; line-height: 1.35; font-weight: 650; outline: none; }
.access-note { margin-bottom: 22px; color: var(--muted); line-height: 1.6; }
form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.field { position: relative; display: flex; align-items: center; }
.field > .lucide, #cost-unit { position: absolute; pointer-events: none; }
.field > .lucide { left: 14px; color: var(--input-icon); width: 17px; }
.field input { padding-left: 42px; }
.field input::placeholder { color: var(--input-icon); font-size: 14px; }
.field .icon-button { position: absolute; right: 2px; }
#flex-token { padding-right: 48px; }
#cost-rate { padding-right: 106px; }
#cost-unit { right: 14px; font-size: 13px; color: var(--muted); }
.trend-heading, .trend-range { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.trend-heading .form-label { margin: 0; }
.trend-heading output { color: var(--accent); font-weight: 600; }
.trend-range { color: var(--muted); font: 13px var(--data-font); }
#trend-days { flex: 1; min-width: 0; height: 32px; margin: 0; accent-color: var(--accent); cursor: pointer; }
.palette-heading { margin-bottom: 7px; flex-wrap: wrap; }
.palette-mode { display: flex; padding: 3px; border-radius: 8px; background: var(--accent-soft); }
.palette-mode button { padding: 6px 12px; border-radius: 6px; color: var(--muted); font-size: 13px; }
.palette-mode button[aria-pressed="true"] { color: var(--accent); background: var(--surface); font-weight: 600; }
#overview-palette { padding-left: 42px; cursor: pointer; min-width: 0; }
.palette-swatch {
  position: absolute;
  left: 14px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  pointer-events: none;
  background: linear-gradient(120deg, var(--accent) 50%, var(--pair) 50%);
  box-shadow: inset 0 0 0 1px #0001;
}
.field-note { display: flex; align-items: flex-start; gap: 7px; margin-top: 9px; color: var(--muted); font-size: 12px; line-height: 1.65; }
.field-note .lucide { width: 14px; height: 14px; margin-top: 3px; }
.message { margin-top: 7px; }
.primary { margin-top: 6px; }
.primary:disabled { opacity: .8; }
.history-note { justify-content: center; margin-top: 15px; }
@media (max-width: 540px) {
  .access-page { padding: 14px 20px 20px; }
  .access-brand { padding-bottom: 10px; }
  .wordmark { font-size: 18px; gap: 7px; }
  .wordmark::before { height: 31px; width: 31px; }
  h1 { margin-top: 16px; font-size: 23px; }
  .access-note { font-size: 13px; margin-bottom: 16px; }
  .dialog-language { padding-inline: 4px; }
  form { gap: 13px; }
}
@media (max-height: 760px) {
  .access-page { padding-block: 12px 16px; }
  .access-brand { padding-bottom: 10px; }
  h1 { margin-top: 14px; }
  .access-note { margin-bottom: 16px; }
  form { gap: 12px; }
  .history-note { margin-top: 12px; }
}
</style>
