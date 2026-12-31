import { formatNumber } from './format.js';

// 折线和金额刻度共用同一纵轴，顶底留出圆点和光环的位置。
export function trendY(value, low, high) {
  return high === low ? .5 : .08 + (high - value) / (high - low) * .82;
}

export function amountTicks(low, high) {
  if (low === null || high === null) return [];
  const span = high - low;
  if (span < .01) return [{ y: .5, label: formatNumber((low + high) / 2, 2) }];
  // 取易读的整步长，最多四条参考线，最小单位为分。
  const target = Math.max(.01, span / 3);
  const unit = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].find(n => n * unit >= target) * unit;
  const first = Math.ceil(low / step);
  const ticks = [];
  for (let i = 0; i < 4; i++) {
    const value = (first + i) * step;
    if (value > high) break;
    ticks.push({ y: trendY(value, low, high), label: formatNumber(value, 2) });
  }
  return ticks;
}

// 按自然日取刻度，而非按记录序号平分，保留无报表日期的间隔。
export function dateTicks(start, end, limit) {
  const days = (end - start) / 86400000;
  const count = Math.min(days + 1, limit);
  return Array.from({ length: count }, (_, i) => {
    const day = days ? Math.round(i * days / (count - 1)) : 0;
    const date = new Date(start + day * 86400000).toISOString().slice(0, 10);
    return { date, x: days ? day / days : .5 };
  });
}

// 只检查浮层覆盖的那段折线，日期稀疏时不能直接取相邻点的高度。
function heightAt(points, x) {
  const i = points.findIndex(p => p.x >= x);
  if (i < 0) return points.at(-1).y;
  if (i === 0) return points[0].y;
  const a = points[i - 1], b = points[i];
  return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
}

export function placeReadout(points, x, right, height, box) {
  if (box.width > right) return null;
  const left = Math.max(0, Math.min(right - box.width, x - box.width / 2));
  const start = left - 6, end = left + box.width + 6;
  const band = points.filter(p => p.x > start && p.x < end).map(p => p.y);
  band.push(heightAt(points, start), heightAt(points, end));
  const above = Math.min(...band) - 13 - box.height;
  const top = above >= 0 ? above : Math.max(...band) + 13;
  return top + box.height <= height ? { left, top } : null;
}
