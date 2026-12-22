# branchway

枝径（Branchway）是面向 GitHub 和 GitLab 的浏览器侧栏文件导航扩展。支持公共仓库的文件树、分支与标签、文件名/路径搜索、Raw 和下载；点击文件在原仓库标签页打开，不在侧栏加载文件内容。

> 默认匿名访问 `github.com` 和 `gitlab.com` 的公共仓库。扩展侧栏提供 GitHub/GitLab 设备授权登录；令牌只保存在 `chrome.storage.local`，由后台脚本添加到只读 API 请求，不使用平台登录 Cookie、不进入云同步。浏览器扩展存储不提供额外加密；设备或浏览器配置文件受入侵时令牌仍可能被读取。

## 本地试用

### 作为 Chrome 扩展加载

1. 打开 `chrome://extensions` 并启用“开发者模式”。
2. 点击“加载已解压的扩展程序”，选择本仓库的 `extension/` 目录。
3. 打开 GitHub 或 GitLab 仓库，再点击工具栏中的枝径图标打开侧栏。
4. 在侧栏顶部“平台账户”点“使用 GitHub 登录”或“使用 GitLab 登录”，然后按提示在平台确认。GitHub/GitLab.com 安装者不需要注册应用或填写 Client ID；应用标识由扩展发布者配置。
5. 展开目录或选择分支/标签；文件在当前仓库标签页打开，Raw 在新标签页打开，下载保存原始字节。分支/标签列表按页加载，更多版本点击“加载更多版本”。

令牌由扩展后台负责刷新并用于只读 API 请求。GitHub 和 GitLab 发布者应用标识均已配置；真实登录和私有仓库访问仍需分别用平台账号验收。公共仓库可匿名浏览。路径搜索首次使用时读取当前版本的目录索引，不下载文件正文；平台返回不完整索引、限流或网络错误时，会显示原因和重试入口。浏览器侧栏左右位置由浏览器设置控制；主题默认跟随系统。

### 自建 GitLab

在顶部“平台账户 → 私有化 GitLab”填写实例 HTTPS 根地址和该实例的公开 Application ID，点击“添加 GitLab 实例”并允许浏览器访问此主机，然后用自己的该实例账号登录。应用由实例管理员或应用所有者注册一次，使用非保密应用、设备授权和只读 `read_api`，不要填写或分发 Client Secret；GitLab.com 的应用 ID 不能用于其他实例。

支持多实例和自定义 HTTPS 端口；地址不接受账号、路径、查询参数或片段。仅支持 HTTPS 根地址部署和已启用设备授权的 GitLab（建议 17.9+）；HTTP、子路径部署及不支持设备授权的旧版本暂不支持。私有网络需先连接公司网络或 VPN，并使用浏览器信任的证书。

每个实例的授权和令牌单独保存。移除实例会清除其本机令牌和配置；同一主机没有其他端口实例时也移除可选主机权限。Chrome 主机权限不区分端口，但扩展的请求和令牌按完整主机及端口区分；撤销平台授权仍需在 GitLab 账户中操作。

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
    │   ├── repository-context.mjs
    │   └── gitlab-instances.mjs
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

公共仓库读取、GitHub/GitLab 设备授权界面、令牌本地存储、只读 API 请求代理和自建 GitLab 多实例配置已实现。GitHub/GitLab.com 应用 ID 均由发布者配置，自建实例由管理员提供对应应用 ID。真实授权、私有仓库和商店发布验收仍未完成。开发计划及每项验收状态见 [`docs/TASKS.md`](docs/TASKS.md)。
