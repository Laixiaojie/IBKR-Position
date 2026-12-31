import { readFileSync } from 'node:fs';
import { parse, compileScript } from '@vue/compiler-sfc';

// 编译组件及其子组件，供 Node 的 Vue 服务端渲染测试直接加载。
export function componentUrl(name) {
  const file = new URL(`../src/components/${name}.vue`, import.meta.url);
  const { descriptor } = parse(readFileSync(file, 'utf8'));
  const code = compileScript(descriptor, { id: name, inlineTemplate: true }).content
    .replace(/from (['"])([^'"]+)\1/g, (_, quote, path) => {
      if (path.endsWith('.vue')) return `from '${componentUrl(path.slice(2, -4))}'`;
      return `from '${path.startsWith('.') ? new URL(path, file).href : import.meta.resolve(path)}'`;
    });
  return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}
