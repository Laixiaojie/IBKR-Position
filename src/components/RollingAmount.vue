<script>
// 轮播会复制整组卡片。只为可见的金额挂载滚轮，屏幕外的副本直接显示最新文本。
const visibility = new WeakMap();
let observer;
function observeAmount(element, visible) {
  observer ??= new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      const state = visibility.get(target);
      if (state) state.value = isIntersecting;
    }
  });
  visibility.set(element, visible);
  observer.observe(element);
  return () => {
    observer.unobserve(element);
    visibility.delete(element);
  };
}
</script>

<script setup>
import { computed, ref, watch } from 'vue';
import NumberFlow, { useCanAnimate } from '@number-flow/vue';
import { formatNumber, signed } from '../format.js';
import { numberTiming } from '../overviewMotion.js';
import { formatNativeMoney } from '../useCurrency.js';
import { usePrivacy } from '../usePrivacy.js';

// value 已是显示币种下的数值。汇率盈亏不再换汇，也不重复显示货币符号。
const props = defineProps({ value: Number, currency: String, withSign: Boolean, spaced: Boolean, card: Boolean });
const { numbersHidden, replaceNumbers } = usePrivacy();
const canAnimate = useCanAnimate();
const amount = ref(null);
const visible = ref(!props.card);
if (props.card) {
  watch(amount, (element, _, cleanup) => {
    if (element) cleanup(observeAmount(element, visible));
  }, { flush: 'post' });
}
const rolling = computed(() => visible.value && canAnimate.value && !numbersHidden.value
  && !replaceNumbers.value && Number.isFinite(props.value));

// 换币时用整笔金额做一次位移，避免每张卡的三个滚轮同时逐位测量布局。
// 同币种更新不换 key，仍由 NumberFlow 逐位滚动。
const shift = () => props.currency === 'CNY' ? 100 : -100;
function enter(el, done) {
  const animation = el.animate({ transform: [`translateY(${shift()}%)`, 'none'] }, numberTiming);
  animation.onfinish = () => done();
}
function leave(el, done) {
  el.setAttribute('aria-hidden', 'true');
  const animation = el.animate({ transform: `translateY(${-shift()}%)` }, numberTiming);
  animation.onfinish = () => done();
}

const format = computed(() => ({
  ...(props.currency ? { style: 'currency', currency: props.currency, currencyDisplay: 'narrowSymbol' }
    : { maximumFractionDigits: 2 }),
  signDisplay: props.withSign ? 'always' : 'auto'
}));
const label = computed(() => {
  if (numbersHidden.value) return '****';
  if (!Number.isFinite(props.value)) return '—';
  const render = value => props.currency ? formatNativeMoney(value, props.currency) : formatNumber(value, 2);
  const text = props.withSign ? signed(props.value, render) : render(props.value);
  return props.spaced ? text.replace(/([$¥])/, '$1\u202f') : text;
});
</script>

<template>
  <span ref="amount" class="amount" :class="{ 'wide-amount': withSign && label.length > 11 }" :style="{ '--characters': label.length }">
    <!-- 隐藏或替换数字时卸载滚轮，避免动画残留真实金额。 -->
    <span v-if="rolling" :class="{ 'card-amount': card }">
      <Transition :css="false" @enter="enter" @leave="leave">
        <NumberFlow :key="card ? currency : undefined" :class="{ spaced }"
          locales="en-US" :value="value" :format="format" :aria-label="label"
          :transform-timing="numberTiming" :spin-timing="numberTiming" :opacity-timing="{ duration: 140 }" />
      </Transition>
    </span>
    <template v-else>{{ label }}</template>
  </span>
</template>

<style scoped>
.amount { font-size: min(1em, 164cqi / var(--characters)); font-variant-numeric: tabular-nums; }
number-flow-vue { --number-flow-mask-width: 0px; --number-flow-mask-height: .08em; }
number-flow-vue.spaced::part(currency) { margin-right: .16em; }
.card-amount { display: inline-grid; position: relative; overflow: clip; white-space: nowrap; }
.card-amount > [aria-hidden] { position: absolute; top: 0; left: 0; }
</style>
