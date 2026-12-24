<script setup>
import { computed } from "vue";
import { formatPercent } from "../format.js";
import { t } from "../i18n.js";
import { usePrivacy } from "../usePrivacy.js";

const props = defineProps({ weight: { type: Number, required: true } });
const { numbersHidden, displayNumber } = usePrivacy();
const allocation = computed(() => displayNumber(formatPercent(props.weight)));
const dots = computed(() => numbersHidden.value ? null : dotLabel(allocation.value.replace('%', '')));
const fill = computed(() => `${Math.max(0, Math.min(1, props.weight)) * 100}%`);

// Five rows per glyph, with one blank column between characters.
const glyphs = {
  0: '111/101/101/101/111', 1: '010/110/010/010/111',
  2: '111/001/111/100/111', 3: '111/001/111/001/111',
  4: '101/101/111/001/001', 5: '111/100/111/001/111',
  6: '111/100/111/101/111', 7: '111/001/010/010/010',
  8: '111/101/111/101/111', 9: '111/101/111/001/111',
  '.': '0/0/0/0/1', '-': '000/000/111/000/000'
};

function dotLabel(text) {
  const rows = Array(5).fill('');
  for (const char of text) {
    if (!glyphs[char]) return null;
    glyphs[char].split('/').forEach((bits, y) => { rows[y] += bits + '0'; });
  }
  // The empty cells form the digits; keep a solid row above and below.
  const width = Math.max(18, rows[0].length + 1);
  const left = Math.ceil((width - rows[0].length + 1) / 2);
  let path = '';
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < width; x++) {
      if (rows[y - 1]?.[x - left] !== '1') path += `M${x + .5} ${y + .5}h.001`;
    }
  }
  return { path, viewBox: `0 0 ${width} 7` };
}

</script>

<template>
  <div class="allocation-gauge" :style="{ '--weight': fill }" role="img" :aria-label="`${t('allocation')} ${allocation}`">
    <div class="allocation-ticks" aria-hidden="true"></div>
    <span class="allocation-label">
      <svg v-if="dots" :viewBox="dots.viewBox" aria-hidden="true">
        <path :d="dots.path" stroke="currentColor" stroke-width=".88" stroke-linecap="round" />
      </svg>
      <template v-else>{{ allocation }}</template>
    </span>
  </div>
</template>

<style scoped>
.allocation-gauge {
  position: absolute;
  inset: 0 0 0 auto;
  --pitch: 2.2px;
  --half-label: calc(3.5 * var(--pitch));
  width: calc(18 * var(--pitch));
  pointer-events: none;
  --peak: clamp(14px, calc(100% - var(--weight)), calc(100% - 14px));
  mask-image: radial-gradient(ellipse 100% 22px at right var(--peak), #000 87%, transparent 102%),
    linear-gradient(to right, transparent 0, #000 22%);
}
.allocation-ticks {
  position: absolute;
  inset: 0 0 0 auto;
  width: 100%;
  color: var(--change);
  z-index: -1;
}
/* Each arc spans the space between the percentage and its own card edge. */
.allocation-ticks::before, .allocation-ticks::after {
  content: '';
  position: absolute;
  inset: 0 0 calc(100% - var(--peak) + var(--half-label));
  background: radial-gradient(circle, currentColor .72px, transparent 1.06px) right bottom / var(--pitch) var(--pitch);
  mask-image: linear-gradient(to top, #000, #0005 32px),
    radial-gradient(ellipse 100% 31px at right calc(100% + var(--half-label)), #000 68%, transparent 100%),
    radial-gradient(ellipse 38px 100% at left top, transparent 87%, #000 103%);
  mask-composite: intersect, add;
}
.allocation-ticks::after {
  inset: calc(var(--peak) + var(--half-label)) 0 0;
  transform: scaleY(-1);
}
.allocation-label {
  position: absolute;
  top: var(--peak);
  right: 0;
  width: 100%;
  text-align: center;
  color: var(--change);
  transform: translateY(-50%);
  font: 600 11px/1 var(--data-font);
}
.allocation-label svg {
  display: block;
  width: 100%;
  height: calc(2 * var(--half-label));
  mask-image: radial-gradient(ellipse 100% 31px at right center, #000 86%, transparent 102%);
}
</style>
