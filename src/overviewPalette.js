export const overviewPalettes = {
  auto: ['redUp', 'greenUp'],
  fixed: ['red', 'green', 'mono', 'coral', 'cobalt', 'lemon', 'flame', 'berry', 'cherry', 'butter', 'peach']
};

export function normalizeOverviewPalette(value) {
  return overviewPalettes.auto.includes(value) || overviewPalettes.fixed.includes(value) ? value : 'redUp';
}

// 只把实际使用的配色传给面板，固定配色不受净值变化影响。
export function resolveOverviewPalette(preference, change) {
  if (overviewPalettes.fixed.includes(preference)) return preference;
  if (!change) return 'neutral';
  if (preference === 'greenUp') return change > 0 ? 'green' : 'red';
  return change > 0 ? 'red' : 'green';
}
