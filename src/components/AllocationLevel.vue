<script setup>
// 从下往上填充 25 行，每行代表 4% 的仓位，不足一行的部分用透明度表示。
defineProps({ weight: Number, label: String });
</script>

<template>
  <g class="allocation-level">
    <text x="22" y="21" dy=".35em" :textLength="label.length > 5 ? 38 : undefined" lengthAdjust="spacingAndGlyphs">{{ label }}</text>
    <g stroke="currentColor" stroke-linecap="round" stroke-width="3.22" stroke-dasharray="0 4.95">
      <path v-for="i in 25" :key="i" :d="`M12 ${155 - (i - 1) * 4.87}h20`"
        :opacity=".115 + .885 * Math.min(1, Math.max(0, weight * 25 - (i - 1)))" />
    </g>
  </g>
</template>
