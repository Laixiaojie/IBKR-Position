import BezierEasing from 'bezier-easing';

// 数字滚动用 Web Animations，折线用 Motion；两者共享同一条减速曲线。
const curve = [0.22, 0.8, 0.28, 1];
export const numberTiming = { duration: 380, easing: `cubic-bezier(${curve})` };
export const trendTiming = { duration: numberTiming.duration / 1000, ease: BezierEasing(...curve) };
