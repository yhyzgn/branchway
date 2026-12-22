# branchway

枝径（Branchway）是面向 GitHub 和 GitLab 的浏览器侧栏文件导航扩展。支持公共仓库的文件树、分支与标签、文件名/路径搜索、Raw 和下载；点击文件在原仓库标签页打开，不在侧栏加载文件内容。

> 默认匿名访问 `github.com` 和 `gitlab.com` 的公共仓库。扩展侧栏提供 GitHub/GitLab 设备授权登录；令牌只保存在 `chrome.storage.local`，由后台脚本添加到只读 API 请求，不使用平台登录 Cookie、不进入云同步。浏览器扩展存储不提供额外加密；设备或浏览器配置文件受入侵时令牌仍可能被读取。

## 本地试用

### 作为 Chrome 扩展加载

1. 打开 `chrome://extensions` 并启用“开发者模式”。
2. 点击“加载已解压的扩展程序”，选择本仓库的 `extension/` 目录。
3. 打开 GitHub 或 GitLab 仓库，再点击工具栏中的枝径图标打开侧栏。
4. 在侧栏“更多浏览选项 → 平台账户”填入自己注册的 GitHub App Client ID 或 GitLab OAuth Application ID，再按页面步骤登录。Client ID 按平台保存在当前浏览器配置文件；Client Secret 不要填入侧栏。

注册步骤与需要勾选的最小权限见[开发说明：注册并配置 OAuth Client ID](docs/DEVELOPMENT.md#注册并配置-oauth-client-id)。
5. 展开目录或选择分支/标签；文件在当前仓库标签页打开，Raw 在新标签页打开，下载保存原始字节。分支/标签列表按页加载，更多版本点击“加载更多版本”。

GitHub App 需启用设备授权并将仓库 Contents、Metadata 权限设为只读；GitLab OAuth 应用需启用设备授权并请求 `read_api`。令牌由扩展后台负责刷新和用于所有只读 API 请求。路径搜索首次使用时读取当前版本的目录索引，不下载文件正文；平台返回不完整索引、限流或网络错误时，会显示原因和重试入口。浏览器侧栏左右位置由浏览器设置控制；主题默认跟随系统。

### 查看交互原型页面

在 `extension/` 目录运行任意静态 HTTP 服务并打开 `side-panel/index.html`；项目当前不需要构建步骤或安装依赖。静态服务的根目录应是 `extension/`，不要从仓库根目录直接打开文档目录。

## 项目目录

```text
branchway/
├── README.md
├── docs/
│   ├── DEVELOPMENT.md
│   └── TASKS.md
└── extension/                 # 在 Chrome 中加载这个目录
    ├── manifest.json
    ├── background/
    │   └── service-worker.js
    ├── platforms/
    │   └── public-repository.mjs
    ├── shared/
    │   ├── platform-config.mjs
    │   ├── device-authorization.mjs
    │   └── repository-context.mjs
    └── side-panel/
        ├── index.html
        ├── app.js
        └── styles.css
```

根目录只放项目说明；`docs/` 只放开发文档和验收清单；`extension/` 是扩展运行边界。

## 项目文件

- `extension/`：可直接加载到 Chrome 的扩展目录。
- `extension/manifest.json`：Chrome Manifest V3 扩展配置和入口。
- `extension/shared/platform-config.mjs`：GitHub/GitLab API 地址、OAuth 设备授权端点和只读权限范围。
- `extension/shared/device-authorization.mjs`：设备授权、访问令牌续期、扩展本地存储和只读 API 请求代理。
- `extension/background/service-worker.js`：后台服务脚本。
- `extension/side-panel/`：侧栏页面、样式和演示交互。
- `docs/DEVELOPMENT.md`：开发说明、当前边界和验证要求。
- `docs/TASKS.md`：分阶段任务和验收状态跟踪。

## 开发状态

公共仓库读取、GitHub/GitLab 设备授权界面、令牌本地存储和带授权只读 API 请求代理已实现。实际 OAuth 登录需在侧栏填写各自 Client ID；自建 GitLab 主机和发布兼容性验收仍未完成。开发计划及每项验收状态见 [`docs/TASKS.md`](docs/TASKS.md)。
