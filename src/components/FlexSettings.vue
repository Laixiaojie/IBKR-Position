<script setup>
import { t, language, toggleLanguage } from "../i18n.js";
import { computed, onMounted, onUnmounted, ref } from "vue";
import { flexDateRange } from "../flexClient.js";
import WeekdayDatePicker from "./WeekdayDatePicker.vue";

const props = defineProps({
  saved: Object,
  costRate: [String, Number],
  editing: Boolean,
  busy: Boolean,
  error: String,
  requestMode: { type: String, default: "proxy" }
});
const emit = defineEmits(["submit", "cancel", "skip", "mode-toggle"]);
const token = ref(props.saved.token);
const queryId = ref(props.saved.queryId);
const maxEndDate = flexDateRange().toDate.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
const toDate = ref(props.saved.toDate || maxEndDate);
function initialStart() {
  if (props.saved.fromDate) return props.saved.fromDate;
  let range;
  try { range = flexDateRange(new Date(), toDate.value); }
  catch { range = flexDateRange(); }
  return range.fromDate.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
}
const fromDate = ref(initialStart());
const dateError = computed(() => {
  if (!fromDate.value || !toDate.value) return t("invalidDateRange");
  try { flexDateRange(new Date(), toDate.value, fromDate.value); return ""; }
  catch (cause) { return t(cause.code); }
});
const rate = ref(props.costRate);
const visible = ref(props.editing);
const dialog = ref(null);
const previousOverflow = document.body.style.overflow;

onMounted(() => {
  dialog.value.showModal();
  document.body.style.overflow = "hidden";
});
onUnmounted(() => {
  document.body.style.overflow = previousOverflow;
});

function dismiss() {
  if (!props.busy) emit(props.editing ? "cancel" : "skip");
}

function submit() {
  if (!props.busy && token.value && queryId.value && !dateError.value) {
    emit("submit", { token: token.value, queryId: queryId.value, fromDate: fromDate.value, toDate: toDate.value }, rate.value);
  }
}
</script>

<template>
  <dialog ref="dialog" class="access-page" aria-labelledby="access-title" @cancel.prevent="dismiss">
    <section class="access-sheet" aria-labelledby="access-title">
      <header class="access-brand">
        <span>{{ t('title') }}</span>
        <button v-if="editing" type="button" :disabled="busy" @click="$emit('cancel')">{{ t('back') }}</button>
        <button type="button" class="skip-button" :disabled="busy" @click="$emit('skip')">{{ t('skip') }}</button>
      </header>
      <h1 id="access-title">{{ editing ? t('account') : t('loginTitle') }}</h1>
      <p class="access-note">{{ t('accountNote') }}</p>
      <button type="button" class="dialog-language" @click="toggleLanguage">{{ language === 'zh' ? 'English' : '中文' }}</button>
      <form @submit.prevent="submit">
        <div class="field">
          <label for="flex-token">Flex Token</label>
          <div class="token-input">
            <input id="flex-token" v-model.trim="token" :type="visible ? 'text' : 'password'"
              :disabled="busy" required autocomplete="off" spellcheck="false" :placeholder="t('tokenPlaceholder')">
            <button type="button" :aria-pressed="visible" @click="visible = !visible">{{ visible ? t('conceal') : t('reveal') }}</button>
          </div>
        </div>
        <div class="field">
          <label for="flex-query">Query ID</label>
          <input id="flex-query" v-model.trim="queryId" :disabled="busy" required inputmode="numeric"
            autocomplete="off" :placeholder="t('queryPlaceholder')">
        </div>
        <div class="date-range">
          <div class="date-range-inputs">
            <div class="field">
              <label for="report-start-date">{{ t('reportStartDate') }}</label>
              <input id="report-start-date" v-model="fromDate" type="date" min="1000-01-01" :max="toDate || maxEndDate"
                :disabled="busy" required :aria-invalid="Boolean(dateError)" aria-describedby="report-date-note report-date-error">
            </div>
            <span class="date-range-separator" aria-hidden="true">—</span>
            <div class="field">
              <label for="report-end-date">{{ t('reportEndDate') }}</label>
              <WeekdayDatePicker id="report-end-date" v-model="toDate" :min="fromDate || '1000-01-01'" :max="maxEndDate"
                :disabled="busy" :invalid="Boolean(dateError)" describedby="report-date-note report-date-error" />
            </div>
          </div>
          <p id="report-date-note" class="field-note">{{ t('reportDateNote') }}</p>
          <p v-if="dateError" id="report-date-error" class="access-error" role="alert">{{ dateError }}</p>
        </div>
        <div class="field">
          <label for="cost-rate">{{ t('costRate') }}</label>
          <input id="cost-rate" v-model="rate" type="number" min="0.0001" step="any" :disabled="busy" inputmode="decimal" required>
        </div>
        <div class="request-mode">
          <button type="button" class="mode-toggle" :disabled="busy" :aria-pressed="requestMode === 'frontend'"
            aria-describedby="request-mode-note" @click="$emit('mode-toggle')">
            <span>{{ t('directMode') }}</span>
            <span class="mode-state">{{ t(requestMode === 'frontend' ? 'enabled' : 'disabled') }}</span>
          </button>
          <p id="request-mode-note">{{ t(requestMode === 'frontend' ? 'directNote' : 'proxyNote') }}</p>
        </div>
        <p v-if="error" role="alert" class="access-error">{{ error }}</p>
        <button type="submit" class="access-submit" :disabled="busy || !token || !queryId || Boolean(dateError)">
          {{ t('save') }}
          <span aria-hidden="true">→</span>
        </button>
      </form>
    </section>
  </dialog>
</template>

<style scoped>
.access-page {
  width: min(424px, calc(100% - 36px));
  max-width: none;
  max-height: calc(100dvh - 36px);
  padding: 0;
  border: 0;
  margin: auto;
  overflow-y: auto;
  background: transparent;
  box-shadow: 0 22px 80px #0006;
}
.access-page::backdrop {
  background: rgba(16, 18, 30, .48);
  backdrop-filter: blur(9px);
  -webkit-backdrop-filter: blur(9px);
}
.access-sheet {
  width: 100%;
  padding: clamp(24px, 6vw, 42px);
  color: var(--dialog-ink);
  background: var(--dialog-bg);
  border-top: 5px solid var(--dialog-accent);
  box-shadow: 0 22px 80px #0006;
}
.access-brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--dialog-line);
  gap: 12px;
  font: italic 23px Georgia, serif;
}
.access-brand button, .token-input button {
  min-height: 44px;
  border: 0;
  background: transparent;
  color: var(--dialog-accent);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.skip-button { margin-left: auto; }
.access-brand button:disabled { opacity: .5; cursor: default; }
.access-sheet h1 {
  margin: 38px 0 12px;
  font: 600 clamp(30px, 8vw, 42px)/1.15 Georgia, "Songti SC", SimSun, serif;
  letter-spacing: -.04em;
}
.access-note { margin: 0 0 32px; color: var(--dialog-muted); font-size: 13px; line-height: 1.7; }
.dialog-language { border: 0; background: transparent; color: var(--dialog-accent); padding: 8px 0; margin: -16px 0 16px; min-height: 44px; cursor: pointer; }
form { display: grid; gap: 20px; }
.field label { color: var(--dialog-muted); font: 600 13px/1.5 "Courier New", "Microsoft YaHei", monospace; }
.field input {
  border: 1px solid var(--input-border);
  border-radius: 3px;
  background: var(--input-bg);
  color: var(--dialog-ink);
  height: 46px;
  font-size: 16px;
}
.field input:focus { border-color: var(--dialog-accent); box-shadow: 0 0 0 2px var(--focus-ring); }
.field input::placeholder { color: var(--dialog-muted); opacity: 1; }
.date-range-inputs { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 8px; align-items: end; }
.date-range-inputs .field { min-width: 0; }
.date-range-inputs input { padding-inline: 5px; }
.date-range-separator { align-self: end; line-height: 46px; color: var(--dialog-muted); }
.date-range .access-error { margin-top: 8px; }
.field-note { margin: 8px 0 0; color: var(--dialog-muted); font-size: 12px; line-height: 1.6; }
.field input[type="date"] { width: 100%; min-width: 0; font-family: inherit; }
:global([data-theme="dark"]) .field input[type="date"] { color-scheme: dark; }
.token-input { position: relative; }
.token-input input { padding-right: 58px; }
.token-input button { position: absolute; right: 3px; top: 1px; padding-inline: 10px; }
.mode-toggle { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 46px; padding: 10px 12px; border: 1px solid var(--input-border); border-radius: 6px; background: var(--input-bg); color: var(--dialog-ink); font: inherit; font-size: 13px; cursor: pointer; }
.mode-toggle[aria-pressed="true"] { border-color: var(--dialog-accent); }
.mode-state { color: var(--dialog-accent); font-weight: 700; flex-shrink: 0; }
.mode-toggle:disabled { opacity: .5; cursor: wait; }
.mode-toggle:enabled:hover { border-color: var(--dialog-accent); }
.request-mode p { margin: 8px 0 0; color: var(--dialog-muted); font-size: 12px; line-height: 1.6; }
.access-submit {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 48px;
  margin-top: 6px;
  padding: 0 16px;
  border: 0;
  border-radius: 3px;
  background: var(--button-bg);
  color: var(--button-ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.access-submit span { font-size: 22px; }
.access-submit:enabled:hover { background: var(--button-hover); }
.access-submit:disabled { opacity: .58; cursor: default; }
.access-error { color: var(--notice); font-size: 13px; overflow-wrap: anywhere; margin: 0; }
button:focus-visible { outline: 2px solid var(--dialog-accent); outline-offset: 3px; }
</style>
