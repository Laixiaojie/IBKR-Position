<script setup>
// 41 条刻度线把量程分为 40 格，每 4 格标出 10%；游标按实际比例定位，不吸附到刻度。
defineProps({ weight: Number, label: String });
</script>

<template>
  <g class="allocation-ruler">
    <path v-for="i in 41" :key="i" :d="`M48 ${159 - (i - 1) * 3.625}h-${(i - 1) % 4 ? 4.5 : 9}`"
      stroke="currentColor" stroke-width="1.44" stroke-linecap="round" :opacity="i - 1 <= weight * 40 ? .77 : .19" />
    <g :transform="`translate(0 ${159 - 145 * weight})`">
      <path d="M5 -9H32L40 0L32 9H5Q1 9 1 5V-5Q1 -9 5 -9Z" />
      <text x="18.4" dy=".35em" fill="var(--paper)" font-size="11.8"
        :textLength="label.length > 4 ? 29 : undefined" lengthAdjust="spacingAndGlyphs">{{ label }}</text>
    </g>
  </g>
</template>
