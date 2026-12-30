import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// 开发和生产构建共用 Vue 插件，负责把 .vue 单文件组件编译成可导入的模块。
export default defineConfig({ plugins: [vue()] });
