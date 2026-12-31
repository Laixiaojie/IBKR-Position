<script setup>
import { computed, ref } from 'vue';
import { SelectRoot, SelectTrigger, SelectContent, SelectViewport, SelectItem, SelectItemText, SelectItemIndicator } from 'reka-ui';
import { Check, ChevronDown } from '../icons.js';

defineOptions({ inheritAttrs: false });
const props = defineProps({ options: { type: Array, required: true }, swatches: Boolean });
const value = defineModel({ type: String, required: true });
const open = ref(false);
const label = computed(() => props.options.find(item => item.value === value.value)?.label);

// 先关闭列表，下一次 Esc 才交给外层日历或原生 dialog。
function onEscape(event) {
  if (!open.value) return;
  event.stopPropagation();
  event.preventDefault();
  open.value = false;
}
</script>

<template>
  <div class="settings-select" @keydown.esc="onEscape">
    <SelectRoot v-model="value" v-model:open="open">
      <SelectTrigger v-bind="$attrs" class="form-input select-trigger">
        <span v-if="swatches" class="palette-swatch" :data-palette="value" aria-hidden="true"></span>
        {{ label }}
        <ChevronDown aria-hidden="true" />
      </SelectTrigger>
      <!-- 保留在 dialog 和日历的 DOM 子树内，避免顶层遮挡和外部点击误判。 -->
      <SelectContent class="select-content" position="popper" :side-offset="6" :collision-padding="12"
        :body-lock="false" :disable-outside-pointer-events="false">
        <!-- 滚动已由浏览器接管时，不让选项再对不可取消的 touchend 调用 preventDefault。 -->
        <SelectViewport class="select-viewport" @touchend.capture="!$event.cancelable && $event.stopPropagation()">
          <SelectItem v-for="item in options" :key="item.value" class="select-item"
            :value="item.value" :disabled="item.disabled" :text-value="item.label">
            <span v-if="swatches" class="palette-swatch" :data-palette="item.value" aria-hidden="true"></span>
            <SelectItemText>{{ item.label }}</SelectItemText>
            <SelectItemIndicator class="select-check"><Check aria-hidden="true" /></SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectRoot>
  </div>
</template>

<style scoped>
.settings-select { min-width: 0; }
.select-trigger, .select-item { display: flex; align-items: center; gap: 10px; text-align: left; }
.select-trigger .lucide { width: 16px; height: 16px; margin-left: auto; color: var(--muted); transition: transform .16s; }
.select-trigger[aria-expanded="true"] .lucide { transform: rotate(180deg); }
.settings-select :deep(.select-content) {
  z-index: 5;
  width: max(106px, var(--reka-select-trigger-width));
  max-height: min(288px, var(--reka-select-content-available-height));
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--menu-shadow);
  transform-origin: var(--reka-select-content-transform-origin);
}
.settings-select :deep(.select-content[data-state="open"]) { animation: menu-in .16s ease-out; }
@keyframes menu-in { from { opacity: 0; transform: scale(.98); } }
.settings-select :deep(.select-viewport) { padding: 5px; overscroll-behavior: contain; scroll-padding: 5px; scrollbar-width: thin; }
.settings-select :deep(.select-viewport::-webkit-scrollbar) { display: block; }
.select-item {
  min-height: 40px;
  padding: 6px 10px;
  border-radius: 7px;
  cursor: pointer;
  user-select: none;
  outline: none;
}
.select-item[data-highlighted] { background: var(--accent-soft); }
.select-item[data-state="checked"] { font-weight: 600; }
.select-item[data-disabled] { opacity: .35; cursor: not-allowed; }
.select-check { display: flex; margin-left: auto; }
.select-check .lucide { width: 16px; height: 16px; stroke-width: 2.25; }
.palette-swatch {
  flex: 0 0 20px;
  height: 20px;
  border-radius: 50%;
  background: linear-gradient(125deg, var(--accent) 49%, var(--pair) 51%);
  box-shadow: inset 0 0 0 1px #80808038;
}
@media (pointer: coarse) { .select-item { min-height: 44px; } }
</style>
