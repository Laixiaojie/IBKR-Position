<script setup>
import { computed } from "vue";
import { formatPercent } from "../format.js";
import { t } from "../i18n.js";
import { usePrivacy } from "../usePrivacy.js";

const props = defineProps({ weight: { type: Number, required: true } });
const { numbersHidden, displayNumber } = usePrivacy();
const allocation = computed(() => displayNumber(formatPercent(props.weight)));
const dots = computed(() => numbersHidden.value ? null : dotLabel(allocation.value));
const fill = computed(() => `${Math.max(0, Math.min(1, props.weight)) * 100}%`);

// Five rows per glyph, with one blank column between characters.
const glyphs = {
  0: '111/101/101/101/111', 1: '010/110/010/010/111',
  2: '111/001/111/100/111', 3: '111/001/111/001/111',
  4: '101/101/111/001/001', 5: '111/100/111/001/111',
  6: '111/100/111/101/111', 7: '111/001/010/010/010',
  8: '111/101/111/101/111', 9: '111/101/111/001/111',
  '.': '0/0/0/0/1', '%': '10001/00010/00100/01000/10001', '-': '000/000/111/000/000'
};

function dotLabel(text) {
  let path = '', offset = 0;
  for (const char of text) {
    if (!glyphs[char]) return null;
    const rows = glyphs[char].split('/');
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '1') path += `M${offset + x + .5} ${y + .5}h.001`;
      }
    });
    offset += rows[0].length + 1;
  }
  return { path, viewBox: `0 0 ${offset - 1} 5` };
}

</script>

<template>
  <div class="allocation-gauge" :style="{ '--weight': fill }" role="img" :aria-label="`${t('allocation')} ${allocation}`">
    <div class="allocation-ticks" aria-hidden="true"></div>
    <span class="allocation-label">
      <svg v-if="dots" :viewBox="dots.viewBox" aria-hidden="true">
        <path :d="dots.path" stroke="currentColor" stroke-width=".83" stroke-linecap="round" />
      </svg>
      <template v-else>{{ allocation }}</template>
    </span>
  </div>
</template>

<style scoped>
.allocation-gauge {
  position: absolute;
  inset: 0 0 0 auto;
  width: 44px;
  pointer-events: none;
  --scale-inset: 4px;
  --peak: clamp(14px, calc(100% - var(--weight)), calc(100% - 14px));
}
.allocation-ticks {
  position: absolute;
  inset: 0 0 0 auto;
  width: 34px;
  color: var(--change);
  opacity: .54;
  z-index: -1;
}
/* Each arc spans the space between the percentage and its own card edge. */
.allocation-ticks::before, .allocation-ticks::after {
  content: '';
  position: absolute;
  inset: 0 0 calc(100% - var(--peak) + 10px);
  background: radial-gradient(circle at 3px 2px, currentColor .85px, transparent 1.25px) right bottom / 4px 4px;
  mask-image: radial-gradient(ellipse 32px 100% at left top, transparent 92%, #000 102%);
}
.allocation-ticks::after {
  inset: calc(var(--peak) + 10px) 0 0;
  transform: scaleY(-1);
}
.allocation-label {
  position: absolute;
  top: var(--peak);
  right: var(--scale-inset);
  transform: translateY(-50%);
  font: 600 11px/1 var(--data-font);
}
.allocation-label svg { display: block; height: 10px; max-width: 40px; }
@media (max-resolution: 1.5dppx) {
  .allocation-label path { stroke-width: 1; }
}
</style>
