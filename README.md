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

浏览器缺少 Flex Token 或 Query ID 时会在模糊的主页上显示登录弹框。点击右上角 skip 可进入模拟数据主页，点击头像可再次打开弹框。首次同步成功后，凭据保存在当前站点的本地存储中。再次打开会直接进入主页并加载报表。头像弹框也可查看或修改已保存的凭据及成本汇率。
