<script>
// 以峰尖为轴上下镜像，离峰尖越远，点阵越窄、越淡。所有卡片共用这组路径。
const pitch = 2.36;
const rows = Array.from({ length: Math.ceil(159 / pitch) }, (_, distance) => {
  const y = distance * pitch;
  const width = 3.6 + 40.4 * Math.exp(-distance / 6.1);
  return {
    path: `M46.45 ${y}h-${width}` + (distance ? `M46.45 ${-y}h-${width}` : ''),
    opacity: .18 + .82 * Math.exp(-distance / 12)
  };
});
</script>

<script setup>
import { computed } from 'vue';

const props = defineProps({ weight: Number, label: String });
// 画布高 173，上下各留 14，峰尖从底部的 159 移到顶部的 14。
const peak = computed(() => 159 - 145 * props.weight);
</script>

<template>
  <g class="allocation-peak" :transform="`translate(0 ${peak})`">
    <g stroke="currentColor" stroke-linecap="round" :stroke-dasharray="`0 ${pitch}`" fill="none">
      <path v-for="(row, i) in rows" :key="i" :d="row.path" :opacity="row.opacity" :stroke-width="i ? 1.88 : 2.16" />
    </g>
    <g :transform="peak < 28 ? 'translate(0 11)' : 'translate(0 -11)'">
      <rect y="-7.5" width="36.5" height="15" fill="var(--paper)" />
      <text x="18.2" dy=".35em" :textLength="label.length > 4 ? 32 : undefined" lengthAdjust="spacingAndGlyphs">{{ label }}</text>
    </g>
  </g>
</template>
