import { ref } from "vue";

// 沿用 index.html 在首屏绘制前设置的主题，避免 Vue 挂载时再次切换。
export const theme = ref(document.documentElement.dataset.theme === "dark" ? "dark" : "light");

// 同步组件状态、主题样式和原生控件配色，存储失败时仍保留本次切换。
export function toggleTheme() {
  theme.value = theme.value === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme.value;
  document.documentElement.style.colorScheme = theme.value;
  try { localStorage.setItem("totalview.theme", theme.value); } catch {}
}
