import test from 'node:test';
import assert from 'node:assert/strict';
import { amountTicks, dateTicks, placeReadout, trendY } from '../src/trendLayout.js';

test('金额轴使用易读步长并与折线共用纵坐标，兼容负数、零和小数', () => {
  const ticks = amountTicks(29924, 32412);
  assert.deepEqual(ticks.map(tick => tick.label), ['30,000', '31,000', '32,000']);
  assert.equal(ticks[1].y, trendY(31000, 29924, 32412));
  assert.deepEqual(amountTicks(-.01, .01).map(tick => tick.label), ['-0.01', '0', '0.01']);
  assert.deepEqual(amountTicks(0, 0), [{ y: .5, label: '0' }]);
  assert.equal(trendY(-7, -7, -7), .5);
  assert.deepEqual(amountTicks(null, null), []);
});

test('日期轴按实际天数跨月，窄屏减少刻度，短区间不重复日期', () => {
  const a = Date.parse('2026-11-30'), b = Date.parse('2026-12-30');
  assert.equal(dateTicks(a, b, 6).length, 6);
  assert.deepEqual(dateTicks(a, b, 4).map(tick => tick.date), ['2026-11-30', '2026-12-10', '2026-12-20', '2026-12-30']);
  assert.equal(dateTicks(a, Date.parse('2026-12-01'), 6).length, 2);
  assert.deepEqual(dateTicks(a, a, 6), [{ x: .5, date: '2026-11-30' }]);
});

test('浮层避开低谷两侧的线段，不越过边界，无空间时回退到标题栏', () => {
  const points = [{ x: 40, y: 65 }, { x: 90, y: 125 }, { x: 140, y: 79 }];
  const box = { width: 112, height: 34 };
  const place = x => placeReadout(points, x, 190, 160, box);
  assert.equal(place(10).left, 0);
  assert.equal(place(180).left + box.width, 190);
  assert.ok(place(90).top + box.height < 65);
  points[0].y = 10;
  assert.equal(place(90), null);
  points[1].y = 30;
  assert.ok(place(90).top > 79);
});

test('仅有两个远距离点时，端点浮层可放在局部线段上下', () => {
  const points = [{ x: 10, y: 150 }, { x: 990, y: 10 }];
  const box = { width: 130, height: 34 };
  assert.ok(placeReadout(points, 10, 995, 168, box).top + box.height < 130);
  assert.ok(placeReadout(points, 990, 995, 168, box).top > 30);
});
