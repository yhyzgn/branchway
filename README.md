# branchway

枝径（Branchway）是面向 GitHub 和 GitLab 的浏览器侧栏文件导航原型。它演示仓库切换、分支与标签选择、文件树、路径搜索、收藏、最近打开和主题设置。

> 当前版本使用内置演示数据，尚未连接 GitHub 或 GitLab API，也不会跟随真实浏览器标签页。请勿将界面中的仓库内容视为远端实时数据。

## 本地试用

### 作为 Chrome 扩展加载

1. 打开 `chrome://extensions` 并启用“开发者模式”。
2. 点击“加载已解压的扩展程序”，选择本仓库目录。
3. 点击工具栏中的枝径图标打开侧栏。

### 查看交互原型页面

在本目录运行任意静态 HTTP 服务并打开 `index.html`；项目当前不需要构建步骤或安装依赖。

## 项目文件

- `manifest.json`、`service-worker.js`：Chrome Manifest V3 扩展配置和侧栏入口。
- `index.html`、`styles.css`、`app.js`：原型界面、样式和演示交互。
- `DEVELOPMENT.md`：开发说明、当前边界和验证要求。
- `TASKS.md`：分阶段任务和验收状态跟踪。

## 开发状态

首版真实平台数据读取、标签页识别和仓库授权仍未实现。开发计划及每项验收状态见 [`TASKS.md`](TASKS.md)。
