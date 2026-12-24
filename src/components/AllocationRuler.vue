<script setup>
// 41 条刻度线把量程分为 40 格，每 4 格标出 10%；游标按实际比例定位，不吸附到刻度。
defineProps({ weight: Number, label: String });
</script>

<template>
  <g class="allocation-ruler">
    <text x="22" y="21" dy=".35em" :textLength="label.length > 5 ? 38 : undefined" lengthAdjust="spacingAndGlyphs">{{ label }}</text>
    <path v-for="i in 41" :key="i" :d="`M48 ${159 - (i - 1) * 118 / 40}h-${(i - 1) % 4 ? 4.5 : 9}`"
      stroke="currentColor" stroke-width="1.44" stroke-linecap="round" :opacity="i - 1 <= weight * 40 ? .77 : .19" />
    <path :transform="`translate(0 ${159 - 118 * weight})`" d="M23 -6H34L40 0L34 6H23Q20 6 20 3V-3Q20 -6 23 -6Z" />
  </g>
</template>
