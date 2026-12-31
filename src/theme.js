import { ref } from "vue";

// 偏好可跟随系统，标题栏按钮则始终按实际显示的明暗状态切换。
const root = document.documentElement;
const systemDark = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
export const themeMode = ref(root.dataset.themeMode || "system");
export const theme = ref(root.dataset.theme === "dark" ? "dark" : "light");

function applyTheme() {
  theme.value = themeMode.value === "system" ? (systemDark?.matches ? "dark" : "light") : themeMode.value;
  root.dataset.theme = theme.value;
  root.style.colorScheme = theme.value;
}

systemDark?.addEventListener("change", () => {
  if (themeMode.value === "system") applyTheme();
});

export function setTheme(mode) {
  if (themeMode.value === mode) return;
  themeMode.value = mode;
  root.dataset.themeMode = mode;
  applyTheme();
  try { localStorage.setItem("totalview.theme", mode); } catch {}
}

// 同步组件状态、主题样式和原生控件配色，存储失败时仍保留本次切换。
export function toggleTheme() {
  setTheme(theme.value === "dark" ? "light" : "dark");
}
