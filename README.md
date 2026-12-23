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

##人类声明

同类工作完全可以由脑图类软件替代，该项目属于纯AI项目，本人不懂编程，该项目需求纯属许愿
上述 文件99.9%基于纯AI生成，已经经过超过8轮的源自MinimaxM4+DeepseekV4.1flash1214的互动式代码review
可能尚存一些细微地方的bug，但整体上不影响软件使用。
该版本为尚未封装为exe的试验性质版本，所有开发均基于workbuddy这款harness软件。因此依赖性条件理论上装了workbuddy就可以自动打开
