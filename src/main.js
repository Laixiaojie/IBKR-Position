import { createApp } from "vue";
import App from "./App.vue";
// 先加载明暗主题的颜色变量，再加载引用这些变量的全局样式。
import "./theme.css";
import "./style.css";

createApp(App).mount("#app");
