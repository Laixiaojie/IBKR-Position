# Totalview

IBKR 持仓面板使用 Vue 单文件组件和 Vite，Flask 提供报表和汇率接口。

## 本地开发

在项目根目录安装依赖：

```powershell
python -m pip install -r requirements.txt
npm ci
```

在两个终端分别运行 `python server.py` 和 `npm run dev`。打开 Vite 输出的本地地址，`/api` 请求会转发到 `127.0.0.1:8000`。

## 使用构建后的页面

运行 `npm run build`，再运行 `python server.py`。通过 [本地 Flask 服务](http://127.0.0.1:8000/) 访问构建后的页面。

首次打开时展示示例数据。展开 Flex 设置，输入 Token 和 Query ID 并同步，成功后面板显示报表数据。Flex 设置保存在当前浏览器对应站点的本地存储中。
