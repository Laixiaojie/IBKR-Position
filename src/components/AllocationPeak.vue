<script>
// 以峰尖为轴上下镜像，离峰尖越远，点阵越窄、越淡。所有卡片共用这组路径。
const pitch = 2.36;
const rows = Array.from({ length: Math.ceil(132 / pitch) }, (_, distance) => {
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
// 点阵从 y=32 开始裁剪，峰尖与标尺共用 y=159 到 41 的量程。
const peak = computed(() => 127 - 118 * props.weight);
</script>

<template>
  <g class="allocation-peak">
    <text x="22" y="21" dy=".35em" :textLength="label.length > 5 ? 38 : undefined" lengthAdjust="spacingAndGlyphs">{{ label }}</text>
    <svg y="32" width="48" height="141" overflow="hidden">
      <g :transform="`translate(0 ${peak})`" stroke="currentColor" stroke-linecap="round" :stroke-dasharray="`0 ${pitch}`" fill="none">
        <path v-for="(row, i) in rows" :key="i" :d="row.path" :opacity="row.opacity" :stroke-width="i ? 1.88 : 2.16" />
      </g>
    </svg>
  </g>
</template>
