<script setup>
import { computed, onMounted, ref } from "vue";
import { motion, useReducedMotion } from "motion-v";
import { SliderRoot, SliderTrack, SliderRange, SliderThumb } from "reka-ui";
import { t, language, toggleLanguage } from "../i18n.js";
import { themeMode } from "../theme.js";
import { flexDateRange } from "../flexClient.js";
import { HISTORY_LIMIT, MIN_TREND_DAYS, reportDay } from "../equityHistory.js";
import { overviewPalettes } from "../overviewPalette.js";
import { ArrowRight, ArrowRightLeft, ChevronDown, ChevronLeft, Eye, EyeOff, FileChartColumn, Globe, Hash,
  Info, KeyRound, LockKeyhole, SlidersHorizontal, UserRound, X } from "../icons.js";
import DateRangePicker from "./DateRangePicker.vue";
import SettingsSelect from "./SettingsSelect.vue";

const props = defineProps({ saved: Object, costRate: [String, Number], trendDays: Number, overviewPalette: String, setupOnly: Boolean, error: String });
const emit = defineEmits(["submit", "close"]);
const dialog = ref(null);
const accountOpen = ref(props.setupOnly || !props.saved.token || !props.saved.queryId);
const visible = ref(false);
const appearance = ref(themeMode.value);
const locale = ref(language.value);
const appearanceOptions = computed(() => ['system', 'light', 'dark'].map(value => ({ value, label: t(value) })));
const languageOptions = [{ value: 'zh', label: '简体中文' }, { value: 'en', label: 'English' }];
const rate = ref(props.costRate);
const days = ref(props.trendDays);
const dragging = ref(false);
const daysLabel = computed(() => `${days.value} ${t('days')}`);
const reducedMotion = useReducedMotion();
const paletteMode = ref(overviewPalettes.fixed.includes(props.overviewPalette) ? 'fixed' : 'auto');
const paletteDraft = ref({ auto: 'redUp', fixed: 'red', [paletteMode.value]: props.overviewPalette });
const paletteOptions = computed(() => overviewPalettes[paletteMode.value].map(value => ({ value, label: t(`palette.${value}`) })));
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
// 旧凭据不完整时，不能让连接页上不可见的无效日期阻止保存。
if (props.setupOnly && dateError.value) {
  form.value.fromDate = reportDay(defaults.fromDate);
  form.value.toDate = maxEndDate;
}
const hasAccount = computed(() => Boolean(form.value.token && form.value.queryId));
const canSave = computed(() => hasAccount.value && !dateError.value);
const tokenAction = computed(() => t(visible.value ? "conceal" : "reveal"));

function toggleAccount() {
  visible.value = false;
  accountOpen.value = !accountOpen.value;
}

function submit() {
  if (!canSave.value) return;
  emit('submit', form.value, props.setupOnly ? null : {
    costRate: rate.value, days: days.value, palette: paletteDraft.value[paletteMode.value],
    appearance: appearance.value, locale: locale.value
  });
}

onMounted(() => dialog.value.showModal());
</script>

<template>
  <dialog ref="dialog" :class="setupOnly ? 'access-page' : 'settings-drawer'" aria-labelledby="access-title"
    @cancel.prevent="emit('close')" @click.self="!setupOnly && emit('close')">
    <template v-if="setupOnly">
      <header class="access-brand">
        <span class="wordmark">{{ t('title') }}</span>
        <button type="button" class="icon-button dialog-language" @click="toggleLanguage">
          <Globe aria-hidden="true" />{{ language === 'zh' ? 'English' : '中文' }}
        </button>
        <button type="button" class="icon-button close-button" :aria-label="t('close')" :title="t('close')" @click="emit('close')">
          <X aria-hidden="true" />
        </button>
      </header>
      <h1 id="access-title" tabindex="-1" autofocus>{{ t('loginTitle') }}</h1>
      <p class="access-note">{{ t('accountNote') }}</p>
    </template>
    <header v-else class="drawer-header">
      <button type="button" class="icon-button back-button" :aria-label="t('goBack')" @click="emit('close')">
        <ChevronLeft aria-hidden="true" />
      </button>
      <h1 id="access-title" tabindex="-1" autofocus>{{ t('settings') }}</h1>
      <button type="button" class="icon-button close-button" :aria-label="t('close')" :title="t('close')" @click="emit('close')">
        <X aria-hidden="true" />
      </button>
    </header>
    <form @submit.prevent="submit">
      <div class="settings-body">
        <div class="account-section">
          <h2 v-if="!setupOnly">
            <button type="button" class="account-toggle" :aria-expanded="accountOpen" :aria-controls="accountOpen ? 'account-fields' : null" @click="toggleAccount">
              <UserRound aria-hidden="true" />{{ t('account') }}
              <span>IBKR</span><ChevronDown class="chevron" aria-hidden="true" />
            </button>
          </h2>
          <div v-if="accountOpen" id="account-fields">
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
            <p class="field-note"><LockKeyhole aria-hidden="true" />{{ t('credentialNote') }}</p>
          </div>
          <p v-else-if="!hasAccount" class="message" role="alert">{{ t('missingCredentials') }}</p>
        </div>
        <section v-if="!setupOnly" class="drawer-section">
          <h2><FileChartColumn aria-hidden="true" />{{ t('reportSettings') }}</h2>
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
        </section>
        <section v-if="!setupOnly" class="drawer-section">
          <h2><SlidersHorizontal aria-hidden="true" />{{ t('displayPreferences') }}</h2>
          <div>
            <div class="trend-heading">
              <span id="trend-days-label" class="form-label">{{ t('trendDays') }}</span>
              <output for="trend-days" aria-hidden="true">{{ daysLabel }}</output>
            </div>
            <div class="trend-range">
              <span aria-hidden="true">{{ MIN_TREND_DAYS }}</span>
              <SliderRoot class="trend-slider" :class="{ dragging }" :model-value="[days]" :min="MIN_TREND_DAYS" :max="HISTORY_LIMIT"
                :step="1" thumb-alignment="overflow" @update:model-value="days = $event[0]"
                @gotpointercapture="dragging = true" @lostpointercapture="dragging = false">
                <SliderTrack class="trend-track"><SliderRange class="trend-fill" /></SliderTrack>
                <SliderThumb id="trend-days" class="trend-thumb" aria-labelledby="trend-days-label" :aria-valuetext="daysLabel">
                  <span class="trend-bubble" aria-hidden="true">{{ daysLabel }}</span>
                </SliderThumb>
              </SliderRoot>
              <span aria-hidden="true">{{ HISTORY_LIMIT }}</span>
            </div>
          </div>
          <div>
            <div class="trend-heading palette-heading">
              <label class="form-label" for="overview-palette">{{ t('overviewPalette') }}</label>
              <div class="palette-mode" role="group" :aria-label="t('overviewPalette')">
                <motion.span class="mode-indicator" aria-hidden="true" :initial="false"
                  :animate="{ x: paletteMode === 'auto' ? '0%' : '100%' }"
                  :transition="{ duration: reducedMotion ? 0 : .18, ease: 'easeOut' }" />
                <button v-for="(_, mode) in overviewPalettes" :key="mode" type="button"
                  :aria-pressed="paletteMode === mode" @click="paletteMode = mode">{{ t(`palette.${mode}`) }}</button>
              </div>
            </div>
            <SettingsSelect id="overview-palette" v-model="paletteDraft[paletteMode]" :options="paletteOptions" swatches />
          </div>
          <div>
            <div class="preference-row">
              <label for="appearance">{{ t('appearance') }}</label>
              <SettingsSelect id="appearance" v-model="appearance" :options="appearanceOptions" />
            </div>
            <div class="preference-row">
              <label for="interface-language">{{ t('interfaceLanguage') }}</label>
              <SettingsSelect id="interface-language" v-model="locale" :options="languageOptions" />
            </div>
          </div>
          <p class="field-note"><Info aria-hidden="true" />{{ t('localHistoryNote') }}</p>
        </section>
      </div>
      <footer>
        <p v-if="error" role="alert" class="message">{{ error }}</p>
        <button type="submit" class="primary" :disabled="!canSave">
          {{ t(setupOnly ? 'save' : 'saveSettings') }}<ArrowRight v-if="setupOnly" aria-hidden="true" />
        </button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
dialog {
  --panel: #fff;
  --surface: #fff;
  --text: #1b1b1e;
  --muted: #64646d;
  --input-icon: #7b7b84;
  --input-border: #d8d8de;
  --line: #e7e7eb;
  --accent: var(--text);
  --accent-soft: #f1f1f4;
  --button-bg: var(--text);
  --button-ink: var(--panel);
  --button-hover: #343439;
  --menu-shadow: 0 8px 26px #17171f1a, 0 2px 5px #17171f0a;
  max-width: none;
  border: 0;
  background: var(--panel);
  color: var(--text);
  overscroll-behavior: contain;
  font-size: 14px;
}
.access-page {
  width: min(468px, 100% - 32px);
  max-height: calc(100dvh - 32px);
  padding: 20px 32px 30px;
  margin: auto;
  border: 1px solid var(--line);
  border-radius: 16px;
  box-shadow: 0 20px 64px #15151b26, 0 4px 14px #15151b0d;
  overflow-y: auto;
  animation: reveal .18s ease-out;
}
:root[data-theme="dark"] dialog {
  --panel: #1c1c1f;
  --surface: #252529;
  --text: #f6f6f8;
  --muted: #b4b4be;
  --input-icon: #a4a4ae;
  --input-border: #45454d;
  --line: #38383f;
  --accent-soft: #34343a;
  --button-hover: #e0e0e5;
  --menu-shadow: 0 10px 30px #0005, 0 2px 5px #0002;
}
@keyframes reveal { from { opacity: 0; transform: translateY(5px) scale(.99); } }
.access-page.settings-leave-active { animation: reveal .15s ease-in reverse; pointer-events: none; }
dialog.settings-leave-active::backdrop { animation: shade .16s ease-in reverse; }
@keyframes shade { from { opacity: 0; } }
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
h1 { font-size: 22px; line-height: 1.35; font-weight: 650; outline: none; }
.access-page h1 { margin: 22px 0 6px; font-size: 26px; }
.access-note { margin-bottom: 22px; color: var(--muted); line-height: 1.6; }
.access-page footer { margin-top: 21px; }
.settings-drawer {
  --gutter: 26px;
  width: 440px;
  height: 100dvh;
  max-height: none;
  margin: 0 0 0 auto;
  padding: 0;
  overflow: hidden;
  box-shadow: -12px 0 48px #10151b1f;
  animation: slide-in .24s cubic-bezier(.2,.8,.25,1);
}
.settings-drawer::backdrop { background: #10161952; animation: shade .2s ease-out; }
@keyframes slide-in { from { transform: translateX(100%); } }
.settings-drawer.settings-leave-active { animation: slide-in .18s ease-in reverse; pointer-events: none; }
/* 标题和操作栏留在滚动区外，展开日历时不会把保存按钮推到屏幕下方。 */
.settings-drawer[open], .settings-drawer form {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
}
.settings-drawer form { grid-template-rows: minmax(0, 1fr) auto; }
.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: calc(12px + env(safe-area-inset-top)) var(--gutter) 12px;
  border-bottom: 1px solid var(--line);
}
.back-button { display: none; }
.settings-drawer .settings-body { padding-inline: var(--gutter); overflow-y: auto; overscroll-behavior: contain; }
.settings-drawer footer {
  padding: 16px var(--gutter) calc(16px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
}
.account-section { padding-block: 10px; }
.access-page .account-section { padding: 0; }
h2, .account-toggle { display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 650; }
.account-toggle { width: 100%; min-height: 44px; }
.account-toggle span { margin-left: auto; color: var(--muted); font-size: 13px; font-weight: 500; }
.chevron { width: 17px; color: var(--muted); transition: transform .18s; }
.account-toggle[aria-expanded="true"] .chevron { transform: rotate(180deg); }
#account-fields, .drawer-section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.settings-drawer #account-fields { padding: 10px 0 12px; }
.drawer-section { padding-block: 20px 22px; border-top: 1px solid var(--line); }
.preference-row { display: flex; align-items: center; justify-content: space-between; font-weight: 600; }
.preference-row :deep(.select-trigger) {
  min-width: 120px;
  justify-content: flex-end;
  padding-inline: 8px 0;
  color: var(--muted);
  font-size: 14px;
  font-weight: 400;
  border: none;
  background: transparent;
}
.preference-row :deep(.select-trigger .lucide) { margin-left: 0; }
@media (hover: hover) {
  .account-toggle:hover .chevron, .preference-row :deep(.select-trigger:hover) { color: var(--text); }
}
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
.trend-heading output { color: var(--accent); font-weight: 600; font-variant-numeric: tabular-nums; }
.trend-range { gap: 14px; margin: 10px 0 -8px; color: var(--muted); font: 13px var(--data-font); }
.trend-slider {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  height: 44px;
  margin-inline: 10px;
  touch-action: pan-y;
  user-select: none;
  cursor: pointer;
}
.trend-track { position: relative; flex: 1; height: 4px; background: var(--line); border-radius: 4px; }
.trend-fill { position: absolute; height: 100%; border-radius: inherit; background: var(--text); }
.trend-thumb {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  box-shadow: inset 0 0 0 1px #0002, 0 1px 5px #0003;
  transition: box-shadow .16s;
}
.dragging .trend-thumb, .trend-thumb:focus-visible { box-shadow: 0 0 0 5px color-mix(in srgb, var(--text) 10%, transparent), 0 1px 6px #0003; }
.trend-bubble {
  position: absolute;
  bottom: calc(100% + 5px);
  left: 50%;
  transform: translate(-50%, 4px);
  opacity: 0;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--button-bg);
  color: var(--button-ink);
  font: 600 12px/18px var(--body-font);
  white-space: nowrap;
  pointer-events: none;
  transition: transform .15s, opacity .15s;
}
.dragging .trend-bubble { transform: translate(-50%, 0); opacity: 1; }
.palette-heading { margin-bottom: 7px; flex-wrap: wrap; }
.palette-mode {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  padding: 3px;
  border-radius: 9px;
  background: var(--accent-soft);
}
.mode-indicator {
  position: absolute;
  inset: 3px auto 3px 3px;
  width: calc(50% - 3px);
  border-radius: 7px;
  background: var(--surface);
  box-shadow: 0 1px 4px #0002;
  pointer-events: none;
}
.palette-mode button { position: relative; padding: 6px 12px; border-radius: 7px; color: var(--muted); font-size: 13px; font-weight: 600; }
.palette-mode button[aria-pressed="true"] { color: var(--text); }
.field-note { display: flex; align-items: flex-start; gap: 7px; color: var(--muted); font-size: 12px; line-height: 1.65; }
#report-date-note { margin-top: 8px; }
.field-note .lucide { width: 14px; height: 14px; margin-top: 3px; }
.message { margin-top: 7px; }
footer .message { margin: 0 0 10px; }
.primary { width: 100%; }
.primary:disabled { opacity: .45; }
@media (max-width: 600px), (max-height: 500px) and (pointer: coarse) {
  .settings-drawer { width: 100%; --gutter: 20px; }
  .drawer-header { justify-content: flex-start; padding-block: calc(6px + env(safe-area-inset-top)) 6px; }
  .drawer-header h1 { font-size: 19px; }
  .drawer-header .close-button { display: none; }
  .back-button { display: inline-flex; margin-left: -12px; color: var(--text); }
  .back-button .lucide { width: 23px; height: 23px; }
  .settings-drawer footer { padding-block: 12px calc(12px + env(safe-area-inset-bottom)); }
}
@media (max-width: 540px) {
  .access-page { padding: 14px 20px 20px; }
  .access-brand { padding-bottom: 10px; }
  .wordmark { font-size: 18px; gap: 7px; }
  .wordmark::before { height: 31px; width: 31px; }
  .access-page h1 { margin-top: 16px; font-size: 23px; }
  .access-note { font-size: 13px; margin-bottom: 16px; }
  .dialog-language { padding-inline: 4px; }
  #account-fields { gap: 13px; }
}
@media (max-width: 360px) {
  .access-page { padding-inline: 14px; }
  .dialog-language .lucide { display: none; }
  .wordmark { font-size: 16px; }
  .settings-drawer { --gutter: 16px; }
}
@media (max-height: 940px) {
  .account-section { padding-block: 6px; }
  .drawer-section { padding-block: 14px; gap: 12px; }
}
@media (max-height: 540px) {
  .access-page { padding-block: 10px 14px; }
  .access-brand { padding-bottom: 6px; }
  .access-page h1 { margin-top: 12px; }
  .access-note { margin-bottom: 12px; }
  #account-fields { gap: 10px; }
  .access-page footer { margin-top: 12px; }
}
</style>
