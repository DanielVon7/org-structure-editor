# 组织架构编辑器

浏览器端组织架构图 / 编制编辑器：纯前端（HTML / CSS / JS，零构建）+ Python 标准库本地服务，无需安装任何第三方依赖。

## 启动

- **Windows**：双击 `启动.bat`，浏览器会自动打开 `http://127.0.0.1:8765`
- **手动**：`python backend/server.py --open`（可选 `--port 8765`）
- 需要 Python 3.8 及以上；`启动.bat` 会依次查找本机 Python 与 PATH 中的 `python`。

## 目录结构

- `frontend/` —— 前端页面与脚本（`index.html`、`js/`、`css/`、`offline.html` 离线查看模板）
- `backend/` —— 本地服务：`server.py`（HTTP 服务）、`store.py`（JSON 数据读写）、`exporters.py`（导出）
- `data/` —— 数据：`types.json` 类型字典、`templates/` 编制模板、`projects/` 项目（每个项目一个文件夹）
- `tools/gen_templates.py` —— 模板生成脚本

## 数据与导出

- 项目数据是 `data/projects/<项目名>/` 下的 JSON 文本文件，可用记事本直接查看和修改。
- 支持导出：架构图 PNG、地图 PNG、离线查看 HTML、Excel 统计表（未安装 openpyxl 时自动导出为 CSV）、项目包 ZIP。
