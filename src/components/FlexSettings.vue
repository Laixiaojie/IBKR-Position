<script setup>
import { computed, ref } from "vue";

const costFxRate = defineModel("costFxRate");
const emit = defineEmits(["synced"]);
const storageKey = "totalview.flexCredentials";

function readCredentials() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || {};
  } catch {
    return {};
  }
}

const saved = ref(readCredentials());
const token = ref(saved.value.token || "");
const queryId = ref(saved.value.queryId || "");
const refreshing = computed(() => token.value && token.value === saved.value.token && queryId.value === saved.value.queryId);
const formCollapsed = ref(false);
const isLoading = ref(false);
const status = ref("");
const failed = ref(false);

async function sync() {
  if (isLoading.value || !token.value || !queryId.value) return;
  const credentials = { token: token.value, queryId: queryId.value };
  const action = refreshing.value ? "刷新" : "同步";
  isLoading.value = true;
  failed.value = false;
  status.value = "";
  try {
    const response = await fetch("/api/flex-statement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials)
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `HTTP ${response.status}`);
    }
    const report = await response.json();
    localStorage.setItem(storageKey, JSON.stringify(credentials));
    localStorage.setItem("costFxRate", costFxRate.value);
    saved.value = credentials;
    emit("synced", report);
    status.value = `${action}完成，ReferenceCode：${report.referenceCode}，共 ${report.holdings.length} 条持仓。`;
  } catch (error) {
    failed.value = true;
    status.value = `${action}失败：${error.message}`;
  } finally {
    isLoading.value = false;
  }
}
</script>

<template>
  <section
    class="flex-panel flex-panel-bottom"
    aria-label="Interactive Brokers Flex query"
  >
    <div
      class="flex-panel-collapse-header"
      role="button"
      :aria-expanded="!formCollapsed"
      aria-controls="flex-form-body"
      @click="formCollapsed = !formCollapsed"
      tabindex="0"
      @keydown.enter.prevent="formCollapsed = !formCollapsed"
      @keydown.space.prevent="formCollapsed = !formCollapsed"
    >
      <span class="collapse-title">FLEX TOKEN 设置</span>
      <span class="collapse-chevron" :style="{ transform: formCollapsed ? 'rotate(0deg)' : 'rotate(180deg)' }">
        <svg viewBox="0 0 12 12"><polyline points="2,8 6,4 10,8"/></svg>
      </span>
    </div>
    <div
      id="flex-form-body"
      class="flex-panel-body"
      :class="{ collapsed: formCollapsed }"
    >
      <form class="flex-panel-body-inner" @submit.prevent="sync">
        <div class="field">
          <label for="tokenBottom">Flex Token</label>
          <input
            id="tokenBottom"
            v-model.trim="token"
            name="token"
            type="password"
            autocomplete="off"
            placeholder="输入 t 参数"
          >
        </div>
        <div class="field">
          <label for="queryIdBottom">Query ID</label>
          <input
            id="queryIdBottom"
            v-model.trim="queryId"
            name="queryId"
            inputmode="numeric"
            autocomplete="off"
            placeholder="输入 q 参数"
          >
        </div>
        <div class="field">
          <label for="costRateBottom">Cost Rate</label>
          <input
            id="costRateBottom"
            v-model.trim="costFxRate"
            name="costRate"
            inputmode="decimal"
            autocomplete="off"
            placeholder="请输入汇率成本"
          >
        </div>
        <button
          class="fetch-button"
          :class="{ 'refresh-button': refreshing }"
          type="submit"
          :disabled="isLoading || !token || !queryId"
        >
          <span v-if="isLoading" class="btn-spinner"></span>
          {{ refreshing ? (isLoading ? '刷新中...' : '刷新持仓') : (isLoading ? '同步中...' : '同步 IBKR 持仓') }}
        </button>
        <p v-if="status" role="status" class="api-status" :class="failed ? 'error' : 'success'">{{ status }}</p>
      </form>
    </div>
  </section>
</template>
