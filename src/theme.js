import { ref } from "vue";

export const theme = ref(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
export function toggleTheme() {
  theme.value = theme.value === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme.value;
  document.documentElement.style.colorScheme = theme.value;
  try { localStorage.setItem("totalview.theme", theme.value); } catch {}
}
