# 枝径开发说明

## 项目目标

枝径是面向 GitHub、GitLab 的浏览器侧栏文件导航工具。用户在代码托管平台查看仓库时，通过侧栏选择仓库和分支、浏览目录、搜索文件路径、收藏文件，并在主页面查看所选文件。后续可用同一套仓库接口增加其他 Git 平台。

## 当前状态：公共仓库浏览

Chrome Manifest V3 侧栏已接入当前标签页上下文和 GitHub/GitLab 公共 API。扩展页面显示真实公共仓库的目录、分支/标签、路径搜索结果，并把文件点击导航到当前标签页的 GitHub/GitLab 原生文件页面。独立打开 `extension/side-panel/index.html` 时仍使用演示数据；演示页面不能证明远端接口行为。

原型已演示：

- GitHub、GitLab 仓库间切换，并根据平台改变界面样式。
- 分支和标签选择器、文件树、文件名或路径搜索、当前目录/整个仓库范围及文件类型筛选。
- 文件预览示意、复制路径和链接、打开平台文件、Raw 和下载操作入口。
- 文件和仓库收藏、最近打开、显示隐藏文件、目录排序、紧凑行距；其中浏览状态使用网页 `localStorage` 保存。
- 左右侧栏位置、浅色/深色/跟随系统主题，以及快捷键和操作说明。

当前标签页识别、公共 GitHub/GitLab 仓库浏览、设备授权流程和扩展本地令牌存储已接入。OAuth 应用 ID 是公开标识，由扩展发布者在 `extension/shared/platform-config.mjs` 配置；安装者只需在侧栏用自己的账号授权，不注册应用、不填写 ID。访问令牌不返回侧栏，由后台代理添加到只读 API 请求，并保存在 `chrome.storage.local`。旧版本保存在本机的自定义 ID 会被删除；若它与发布者 ID 不同，对应旧令牌和待授权记录也会删除。GitHub 与 GitLab 的发布者应用 ID 均已配置。自建 GitLab 已接入按实例配置、可选主机权限、独立授权和令牌存储；真实 OAuth 在线授权和私有仓库访问尚未验收。

## 发布者配置 OAuth 应用

GitHub/GitLab.com 安装者不应创建 OAuth 应用或输入 Client ID。扩展发布者分别注册应用，并把公开的应用 ID 配置在 `extension/shared/platform-config.mjs`；Client Secret 不能写进扩展，因为商店中的扩展代码可被用户读取。注册和权限只需每个平台由发布者完成一次。自建 GitLab 需由该实例管理员或应用所有者注册非保密应用并提供公开 Application ID，安装者在“平台账户”添加实例后用自己的账号授权。

### GitHub App

1. 在发布者 GitHub 账户下打开 [新建 GitHub App](https://github.com/settings/apps/new)。
2. 启用 **Device Flow**，仓库 **Contents** 和 **Metadata** 权限设为 **Read-only**，不配置写权限。
3. 在 `extension/shared/platform-config.mjs` 的 `AUTH_VARIABLES.GitHub.oauthClientId` 设置公开 Client ID。用户授权只对其账号及已安装、获准访问的仓库生效；组织可能要求管理员批准。

### GitLab OAuth 应用

1. 在发布者 GitLab.com 账户下创建 OAuth 应用并启用 **Device authorization grant**。
2. 仅申请 `read_api`，不申请完整读写范围 `api`。
3. 将公开 Application ID 设置在 `AUTH_VARIABLES.GitLab.oauthClientId`。当前已配置；GitLab 用户在侧栏确认授权后，扩展只请求 `read_api` 范围。Client Secret 不得加入扩展。

安装者打开“平台账户”后，选择平台并确认设备授权即可。令牌只存于扩展本地，不同步；从扩展移除令牌不会撤销平台侧授权。浏览器配置文件或设备受入侵时，令牌仍可能被读取。

GitHub 参考：[注册 GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)、[设备授权流程](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app#using-the-device-flow-to-generate-a-user-access-token)。GitLab 参考：[OAuth 2.0 设备授权流程](https://docs.gitlab.com/api/oauth2/#device-authorization-grant-flow)、[GitLab OAuth 应用设置](https://docs.gitlab.com/integration/oauth_provider/)。

### 自建 GitLab 配置

在侧栏顶部“平台账户 → 私有化 GitLab”添加 HTTPS 根地址与该实例的 Application ID。实例需启用设备授权（建议 GitLab 17.9+）、仅申请 `read_api`，不保存 Secret。HTTP、子路径部署和不支持设备授权的旧实例暂不支持；内网需能从浏览器访问且证书受信任。

扩展声明 `optional_host_permissions: ["https://*/*"]`，仅在用户添加实例时请求该主机。Chrome 的主机权限不区分端口；代码按完整主机和端口区分实例、设备授权、续期和令牌。实例地址不能含账号、路径、查询参数或片段。修改同一实例的应用 ID 会清除原授权；移除实例清除其本机配置与令牌，并在同主机没有其他实例时释放主机权限，不撤销平台授权。

## 技术和文件

项目目前没有构建工具或依赖清单，原型和 URL 解析测试使用浏览器原生 API 与 Node.js 内置测试模块。`tests/repository-context.test.mjs` 覆盖仓库 URL 解析。`extension/manifest.json` 声明 Chrome Manifest V3、`sidePanel` 权限和侧栏入口；`extension/background/service-worker.js` 在安装后设置点击扩展图标打开侧栏；`extension/side-panel/index.html` 定义侧栏与演示主页面；`extension/side-panel/styles.css` 定义布局、平台和主题样式；`extension/side-panel/app.js` 定义演示数据、界面状态、渲染和浏览器本地行为。

| 文件 | 责任 |
|---|---|
| `extension/manifest.json` | 扩展名称、版本、权限、后台脚本和侧栏入口 |
| `extension/background/service-worker.js` | 扩展安装及点击图标时打开侧栏 |
| `extension/side-panel/index.html` | 侧栏与原型主页面结构、内置 SVG 图标 |
| `extension/side-panel/styles.css` | 布局、响应、GitHub/GitLab 视觉风格和主题 |
| `extension/side-panel/app.js` | 侧栏状态、真实文件树、搜索、主页面导航和静态演示 |
| `extension/platforms/public-repository.mjs` | GitHub/GitLab 统一 API、可选 Bearer 授权、分支/标签、目录/路径索引、链接和下载 |
| `extension/shared/platform-config.mjs` | 平台 API 地址、设备授权端点和请求的只读范围 |
| `extension/shared/device-authorization.mjs` | 发布者应用配置、旧本地配置清理、设备授权、轮询、续期、本地令牌存储及只读请求代理 |
| `extension/shared/repository-context.mjs` | GitHub/GitLab 及已配置 GitLab 主机的 URL 解析和安全上下文整理 |
| `extension/shared/gitlab-instances.mjs` | 自建 GitLab 地址、公开 Application ID 和主机权限格式校验 |
| `tests/repository-context.test.mjs` | Node.js 内置测试，验证支持与拒绝的 URL |
| `tests/public-repository.test.mjs` | 注入式 fetch 测试，验证两平台适配、分页、SHA、下载和 API 错误 |
| `tests/device-authorization.test.mjs` | 验证设备授权轮询、令牌存储边界、续期、旧本地配置清理、未配置应用拒绝登录和只读 API 代理 |
| `docs/DEVELOPMENT.md` | 开发边界、结构、数据流、实现约定和验证要求 |
| `docs/TASKS.md` | 按状态维护的实现和验收任务清单 |

目录约定：仓库根目录只放项目级入口和说明；`extension/` 是 Chrome 的加载根目录，不能把开发文档或仓库级脚本放进去；`extension/background/` 只放后台脚本；`extension/side-panel/` 只放侧栏页面及其直接资源；`extension/shared/` 放扩展各部分共用的纯逻辑；`docs/` 放开发、设计和验收文档；`tests/` 放不需要扩展运行环境的 Node.js 单元测试。后续出现真实平台代码时，按职责在 `extension/` 内增加 `platforms/`（平台适配器）、`shared/`（跨页面共享类型和工具）等目录，不为尚未存在的代码预建空目录。

## 本地查看原型

1. 在 Chrome 打开 `chrome://extensions`，启用“开发者模式”。
2. 选择“加载已解压的扩展程序”，选中本项目的 `extension/` 目录。
3. 点击工具栏上的枝径图标打开侧栏。
4. 若要查看原型演示主页面，可通过本地静态 HTTP 服务打开 `extension/side-panel/index.html`；不需要构建步骤。加载到扩展后，打开公共仓库会显示真实文件树；选择文件会更新原仓库标签页。

修改 `extension/side-panel/` 下的 HTML/CSS/JS 后刷新扩展或重新加载页面。修改后台脚本或 `extension/manifest.json` 后，在扩展管理页重新加载扩展。

## 目标结构和数据流

实现真实平台数据后，应将平台 API 隔离在适配层，避免界面直接依赖 GitHub 或 GitLab 的响应结构。初期只需两个适配器；确有第三个平台需求再扩展，不提前增加泛化框架。

```mermaid
flowchart LR
  A[当前浏览器标签页 URL] --> B[识别平台、仓库、分支和路径]
  B --> C[统一的仓库浏览操作]
  C --> D[GitHub 或 GitLab 适配器]
  D --> E[目录、分支、文件和权限结果]
  E --> F[侧栏显示树、搜索和状态]
  F --> G[主页面打开平台文件]
  F --> H[本地保存用户浏览偏好]
```

推荐按下列界面无关的操作组织适配器：

- `parseRepositoryContext(url)`：解析 `github.com` 或 `gitlab.com` 的仓库 URL，返回仓库路径、页面类型、引用字符串和文件/目录路径；不支持或无法解析时返回可说明的状态。调用方在 `extension/background/service-worker.js` 监听活动标签页和导航，并把上下文发送给侧栏。带斜线的分支名与路径仅靠 URL 片段无法无歧义分开，首版按第一个片段识别引用，不猜测余下的分支名。
- 公共仓库适配器读取默认分支、分支和标签、按目录读取文件树，并通过递归目录索引提供路径搜索。搜索只取文件路径，不取文件正文。
- 选择文件时，扩展将同一仓库标签页导航到平台原生文件页面；Raw 和下载分别使用固定平台 URL 或公共文件 API。
- 分支/标签选择使用对应提交 SHA 读取目录数据，避免同名分支和标签读错版本；平台文件页链接仍使用显示名称。
- Raw URL 和下载链接应在适配器中按平台规则生成，并分别处理私有仓库访问和浏览器下载限制。

统一仓库身份至少区分平台、主机、仓库路径；GitLab 项目路径允许多层群组。引用（分支或标签）和文件路径应作为分开的字段处理。用户数据不可仅以仓库短名称作为键。

## 实现约定

- 先保持只读：不申请写权限，不实现编辑或提交。令牌配置只用于读取 API；浏览器扩展不定义或保存 `client_secret`。
- 以当前标签页为上下文。默认只为 `https://github.com/*`、`https://api.github.com/*` 和 `https://gitlab.com/*` 声明主机权限；自建 GitLab 由用户添加时单独申请可选 HTTPS 主机权限，不声明宽泛的 `tabs` 权限。标签页切换或导航后，取消旧请求；解析失败时明确显示原因，不保留看似有效的旧仓库内容。文件跳转只更新提供上下文的原标签页，并在更新前核对仓库身份。
- 目录按需展开加载；切换引用后重新确认当前路径存在。数据未取到时不能继续显示旧引用的文件内容。
- 搜索明确区分仓库范围和当前目录范围，并支持加载中、无结果和请求失败状态。GitHub 递归树若返回 truncated 或超过其目录端点 1000 项限制，不能把部分结果显示成完整搜索结果。
- 区分未授权、无权访问、仓库不存在、网络失败、限流、路径不存在和不支持预览的文件。错误信息给出用户能采取的下一步。
- OAuth Client ID 是发布者提供的公开应用标识，放在 `extension/shared/platform-config.mjs`；GitHub/GitLab.com 安装者不得被要求自行注册应用或填写 ID；自建实例使用管理员提供的公开 Application ID。访问令牌只存 `chrome.storage.local`，并将其访问级别设为 `TRUSTED_CONTEXTS`；不使用 `storage.sync`，不把令牌返回侧栏、注入页面、放入 URL 或日志。扩展不保存 Client Secret。Chrome 本地存储没有由扩展实现的额外加密；设备或浏览器配置文件受入侵时令牌仍可能被读取，不能将其描述成端到端加密。GitHub App 仅需 Contents/Metadata 只读权限；GitLab OAuth 请求只读 `read_api`。
- 当前原型使用网页 `localStorage` 保存偏好、收藏和最近记录。真实扩展应迁移到 `chrome.storage.local`，不要保存可避免保存的仓库内容；明确用户数据删除入口及其影响。
- 页面内容使用 DOM API 和 `textContent` 显示，不把仓库文件或 API 文本拼进 `innerHTML`。
- 所有按钮和菜单支持键盘操作；弹层具有可读名称、展开状态和清晰焦点。遵守减少动态效果设置。
- 主题默认跟随系统；用户明确选择浅色或深色后保留选择。平台风格通过语义变量和少量平台差异样式表达。

## 验证要求

每个任务完成时在 `docs/TASKS.md` 更新状态，并写明验证证据（命令、检查的交互或截图记录）及未解决风险。不得将原型演示数据的表现记为真实平台接口通过。

真实数据开发阶段至少逐平台验证：公开仓库、私有仓库无授权和获授权、无权访问、无效仓库、分支与标签切换、深层 GitLab 群组路径、空目录/空结果、路径不存在、文本文件、二进制/大文件、限流或网络错误。覆盖扩展侧栏实际运行环境，而不只在静态网页预览中检查。

- 现阶段没有构建命令；URL 解析与公共 API 适配器使用 Node.js 内置测试。更改脚本后执行 `node --check extension/side-panel/app.js`、`node --check extension/background/service-worker.js`、`node --check extension/platforms/public-repository.mjs`，并运行 `node --test tests/repository-context.test.mjs tests/public-repository.test.mjs tests/device-authorization.test.mjs tests/gitlab-instances.test.mjs tests/gitlab-worker.test.mjs`。本轮五个脚本的 `node --check` 均通过，测试通过 40 项；本地 Chromium 预览已打开“平台账户”并确认自建 GitLab 表单、实例空状态和无控制台错误。真实自建站点的设备授权、主机权限弹窗和私有项目仍需真实账号与站点验收。新增或改变真实行为时，补充覆盖用户可见结果的自动化检查；每次只运行直接覆盖本次修改和受影响调用方的检查。

## 尚待决定或核验

- 公开仓库匿名访问保持可用；私有仓库需要用发布者配置的应用完成平台设备授权。公共 API 的 404 无法区分仓库不存在和私有仓库，因此提示两种可能，不声称已判断用户权限。扩展移除本地令牌不等于撤销平台侧授权。
- 首次上线前需用真实账号完成 GitHub、GitLab.com 及自建 GitLab 设备授权与私有仓库验收；自建主机配置已实现，未接入 OAuth 撤销。
- 自建实例仅支持 HTTPS 根地址与设备授权；HTTP、子路径和旧版本授权尚不支持。
- 真实平台文件打开位置、Raw/下载行为和大文件预览限制。
- 目标浏览器除 Chrome 外是否包括 Edge，以及扩展商店发布方式。
