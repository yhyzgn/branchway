import { createRepositoryClient } from "../platforms/public-repository.mjs";
import { AUTH_VARIABLES } from "../shared/platform-config.mjs";
import { parseRepositoryContext } from "../shared/repository-context.mjs";
import { normalizeGitLabApplicationId, normalizeGitLabInstance, permissionPatternForGitLab } from "../shared/gitlab-instances.mjs";

(() => {
  const file = (path) => ({ type: "file", path, name: path.split("/").at(-1) });
  const folder = (path, children) => ({ type: "folder", path, name: path.split("/").at(-1), children });

  const repositories = {
    vscode: {
      id: "vscode",
      provider: "GitHub",
      host: "github.com",
      owner: "microsoft",
      name: "vscode",
      defaultRef: "main",
      webUrl: "https://github.com/microsoft/vscode",
      refs: [
        { name: "main", type: "branch" },
        { name: "release/1.103", type: "branch" },
        { name: "insider", type: "branch" },
        { name: "1.104.0", type: "tag" },
        { name: "1.103.2", type: "tag" },
      ],
      tree: [
        folder(".github", [folder(".github/workflows", [file(".github/workflows/ci.yml")])]),
        folder("extensions", [
          folder("extensions/git", [folder("extensions/git/src", [file("extensions/git/src/commands.ts"), file("extensions/git/src/repository.ts")])]),
        ]),
        folder("src", [
          folder("src/vs", [
            folder("src/vs/base", [
              folder("src/vs/base/common", [file("src/vs/base/common/strings.ts"), file("src/vs/base/common/uri.ts")]),
            ]),
            folder("src/vs/workbench", [
              folder("src/vs/workbench/browser/parts/editor", [file("src/vs/workbench/browser/parts/editor/editorPart.ts")]),
              folder("src/vs/workbench/contrib/search/browser", [file("src/vs/workbench/contrib/search/browser/searchView.ts")]),
            ]),
          ]),
        ]),
        folder("test", [folder("test/unit", [file("test/unit/strings.test.ts")])]),
        folder(".devcontainer", [file(".devcontainer/devcontainer.json")]),
        file(".gitignore"),
        file("package.json"),
        file("README.md"),
      ],
    },
    gitlab: {
      id: "gitlab",
      provider: "GitLab",
      host: "gitlab.com",
      owner: "gitlab-org",
      name: "gitlab",
      defaultRef: "master",
      webUrl: "https://gitlab.com/gitlab-org/gitlab",
      refs: [
        { name: "master", type: "branch" },
        { name: "next", type: "branch" },
        { name: "17-11-stable", type: "branch" },
        { name: "v17.11.0-ee", type: "tag" },
        { name: "v17.10.0-ee", type: "tag" },
      ],
      tree: [
        folder(".gitlab", [folder(".gitlab/ci", [file(".gitlab/ci/test.gitlab-ci.yml")])]),
        folder("app", [
          folder("app/models", [file("app/models/project.rb"), file("app/models/user.rb")]),
          folder("app/services", [folder("app/services/projects", [file("app/services/projects/create_service.rb")])]),
          folder("app/views", [folder("app/views/projects", [file("app/views/projects/show.html.haml")])]),
        ]),
        folder("config", [file("config/application.rb"), file("config/routes.rb")]),
        folder("spec", [folder("spec/models", [file("spec/models/project_spec.rb")])]),
        folder("doc", [folder("doc/development", [file("doc/development/contributing.md")])]),
        file(".gitlab-ci.yml"),
        file("Gemfile"),
        file("README.md"),
      ],
    },
  };

  const snippets = {
    "src/vs/base/common/uri.ts": [
      "import { startsWith } from './strings.js';",
      "import { Schemas } from './network.js';",
      "",
      "export class URI {",
      "  static revive(data: UriComponents | URI): URI {",
      "    if (data instanceof URI) {",
      "      return data;",
      "    }",
      "    return new URI(data.scheme, data.authority, data.path, data.query, data.fragment);",
      "  }",
      "",
      "  constructor(",
      "    readonly scheme: string,",
      "    readonly authority: string,",
      "    readonly path: string,",
      "    readonly query: string,",
      "    readonly fragment: string,",
      "  ) {}",
      "}",
    ],
    "src/vs/workbench/browser/parts/editor/editorPart.ts": [
      "import { Disposable } from '../../../base/common/lifecycle.js';",
      "import { EditorGroupView } from './editorGroupView.js';",
      "",
      "export class EditorPart extends Disposable {",
      "  private readonly groups = new Map<number, EditorGroupView>();",
      "",
      "  get activeGroup(): EditorGroupView | undefined {",
      "    return this.groups.get(this.activeGroupId);",
      "  }",
      "",
      "  openEditor(input: EditorInput): Promise<void> {",
      "    return this.activeGroup?.openEditor(input) ?? Promise.resolve();",
      "  }",
      "}",
    ],
    "src/vs/workbench/contrib/search/browser/searchView.ts": [
      "import { SearchModel } from '../common/searchModel.js';",
      "import { TreeView } from '../../../browser/parts/views/treeView.js';",
      "",
      "export class SearchView extends TreeView {",
      "  constructor(private readonly model: SearchModel) {",
      "    super({ id: 'workbench.view.search' });",
      "  }",
      "",
      "  refresh(): void {",
      "    this.setInput(this.model.searchResult);",
      "  }",
      "}",
    ],
    "extensions/git/src/repository.ts": [
      "export interface RepositoryState {",
      "  readonly root: string;",
      "  readonly branch: string | undefined;",
      "  readonly changes: readonly Change[];",
      "}",
      "",
      "export class Repository {",
      "  constructor(readonly root: string) {}",
      "",
      "  async getState(): Promise<RepositoryState> {",
      "    const branch = await this.getBranch();",
      "    const changes = await this.getChanges();",
      "    return { root: this.root, branch, changes };",
      "  }",
      "}",
    ],
    "app/models/project.rb": [
      "# A project groups repository data and access rules.",
      "class Project < ApplicationRecord",
      "  include HasRepository",
      "  include Namespaceable",
      "",
      "  belongs_to :namespace",
      "  has_many :members, class_name: 'ProjectMember'",
      "  has_many :merge_requests, inverse_of: :target_project",
      "",
      "  validates :path, presence: true",
      "  validates :visibility_level, inclusion: { in: visibility_levels.values }",
      "",
      "  def full_path",
      "    namespace.full_path + '/' + path",
      "  end",
      "end",
    ],
    "app/services/projects/create_service.rb": [
      "module Projects",
      "  class CreateService < BaseService",
      "    def execute",
      "      project = namespace.projects.build(project_params)",
      "      project.creator = current_user",
      "",
      "      return project unless project.save",
      "",
      "      RepositorySetupService.new(project, current_user).execute",
      "      project",
      "    end",
      "  end",
      "end",
    ],
    "README.md": [
      "# Repository overview",
      "",
      "This local preview shows how a file can be inspected without", 
      "leaving the current repository page.",
      "",
      "## Navigation",
      "",
      "- Browse folders and switch refs.",
      "- Search by file name or path.",
      "- Save files for quick access.",
    ],
    "package.json": [
      "{",
      '  "name": "repository-browser-demo",',
      '  "private": true,',
      '  "scripts": {',
      '    "check": "tsc --noEmit"',
      "  }",
      "}",
    ],
  };

  const saved = readSavedState();
  const persisted = saved && typeof saved === "object" ? saved : {};
  const state = {
    repoId: "vscode",
    ref: "main",
    refKind: "branch",
    refPickerType: "branch",
    view: "files",
    selectedPath: "src/vs/base/common/uri.ts",
    query: "",
    scope: "repo",
    fileType: "all",
    currentPath: "",
    expanded: new Set([
      ".github", ".github/workflows", "extensions", "extensions/git", "src", "src/vs", "src/vs/base", "src/vs/base/common",
    ]),
    favorites: new Set(persisted.favorites || []),
    repoFavorites: new Set(persisted.repoFavorites || []),
    recent: Array.isArray(persisted.recent) ? persisted.recent : [
      { repoId: "vscode", path: "src/vs/base/common/uri.ts", label: "刚刚打开" },
      { repoId: "vscode", path: "src/vs/workbench/contrib/search/browser/searchView.ts", label: "今天" },
    ],
    showHidden: persisted.showHidden !== false,
    sortMode: persisted.sortMode || "folders-first",
    compact: persisted.compact === true,
    position: persisted.position === "left" ? "left" : "right",
    theme: ["system", "light", "dark"].includes(persisted.theme) ? persisted.theme : "system",
    refSearch: "",
    pageContext: { status: globalThis.chrome?.runtime?.sendMessage ? "loading" : "demo" },
    pageContextUpdatedAt: 0,
    liveRepo: null,
    liveClient: null,
    liveStatus: "idle",
    liveError: "",
    directories: new Map(),
    paths: null,
    pathsStatus: "idle",
    pathsError: "",
    refsStatus: "idle",
    refsError: "",
    refsNext: { branch: 1, tag: 1 },
  };

  const $ = (selector) => document.querySelector(selector);
  function createIcon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("ui-icon", `icon-${name}`);
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `#icon-${name}`);
    svg.append(use);
    return svg;
  }
  const panel = $(".sidebar");
  const repoTrigger = $("#repo-trigger");
  const refTrigger = $("#ref-trigger");
  const moreButton = $("#more-button");
  const repoPopover = $("#repo-popover");
  const refPopover = $("#ref-popover");
  const morePopover = $("#more-popover");
  const fileSearch = $("#file-search");
  const toast = $("#toast");
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  let toastTimer;
  let liveController;
  const authTimers = new Map();
  const authFlowIds = new Map();
  let activeAuth = null;
  let gitlabInstances = [];
  const authStatuses = new Map();
  const authKey = (provider, host = "") => `${provider}:${host || (provider === "GitLab" ? "gitlab.com" : "github.com")}`;
  let contextKey = "";
  let searchTimer;

  validateDemoData();

  function readSavedState() {
    try {
      return JSON.parse(localStorage.getItem("repo-sidebar-prototype") || "{}");
    } catch {
      return {};
    }
  }

  function saveState() {
    try {
      localStorage.setItem("repo-sidebar-prototype", JSON.stringify({
        favorites: [...state.favorites],
        repoFavorites: [...state.repoFavorites],
        recent: state.recent.slice(0, 30),
        showHidden: state.showHidden,
        sortMode: state.sortMode,
        compact: state.compact,
        position: state.position,
        theme: state.theme,
      }));
    } catch {
      showToast("浏览器未允许保存；本次打开期间仍可继续使用。");
    }
  }

  function validateDemoData() {
    for (const repo of Object.values(repositories)) {
      const paths = new Set();
      const visit = (entries) => {
        for (const entry of entries) {
          if (!entry.path || paths.has(entry.path)) {
            throw new Error(`示例仓库路径无效或重复：${entry.path || "(empty)"}`);
          }
          paths.add(entry.path);
          if (entry.type === "folder") visit(entry.children);
        }
      };
      visit(repo.tree);
      if (paths.size === 0 || !repo.refs.some((ref) => ref.name === repo.defaultRef)) {
        throw new Error(`示例仓库数据不完整：${repo.id}`);
      }
    }
  }

  function currentRepo() {
    return state.liveRepo || repositories[state.repoId];
  }

  function collectFiles(entries = currentRepo().tree, output = []) {
    for (const entry of entries) {
      if (entry.type === "folder") collectFiles(entry.children || [], output);
      else output.push(entry);
    }
    return output;
  }

  function extensionOf(path) {
    const name = path.split("/").at(-1);
    if (name.startsWith(".") && !name.slice(1).includes(".")) return name.slice(1).toLowerCase();
    return (name.split(".").at(-1) || "").toLowerCase();
  }

  function fileKind(path) {
    const ext = extensionOf(path);
    const isTest = path.split("/").some((part) => ["test", "tests", "spec"].includes(part.toLowerCase())) || path.includes(".test.") || path.includes(".spec.") || path.includes("_spec.");
    if (["tsx", "jsx"].includes(ext)) return { label: ext.toUpperCase(), language: ext === "tsx" ? "TypeScript JSX" : "JavaScript JSX", category: isTest ? "tests" : "code", className: ext };
    if (["ts", "js", "go", "rs", "py", "rb", "java", "kt", "css", "scss", "html", "haml"].includes(ext)) {
      const names = { ts: "TypeScript", js: "JavaScript", go: "Go", rs: "Rust", py: "Python", rb: "Ruby", java: "Java", kt: "Kotlin", css: "CSS", scss: "SCSS", html: "HTML", haml: "Haml" };
      return { label: ext.toUpperCase(), language: names[ext], category: isTest ? "tests" : "code", className: ext };
    }
    if (["md", "mdx", "txt", "rst"].includes(ext)) return { label: "MD", language: "Markdown", category: "docs", className: "md" };
    if (["json", "yml", "yaml", "toml", "xml", "gitignore"].includes(ext)) return { label: ext.toUpperCase().slice(0, 4), language: ext === "yml" || ext === "yaml" ? "YAML" : ext.toUpperCase(), category: "config", className: ext };
    return { label: ext.toUpperCase().slice(0, 4) || "FILE", language: "文本文件", category: "other", className: "" };
  }

  function formatSize(path) {
    const size = (path.length * 137 + 420) % 4800 + 280;
    return size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`;
  }

  function isHidden(entry) {
    return entry.name.startsWith(".");
  }

  function sortedEntries(entries) {
    return entries
      .filter((entry) => state.showHidden || !isHidden(entry))
      .slice()
      .sort((a, b) => {
        if (state.sortMode === "folders-first" && a.type !== b.type) return a.type === "folder" ? -1 : 1;
        return a.name.localeCompare(b.name, "zh-CN", { sensitivity: "base" });
      });
  }

  function createFileMark(path) {
    const mark = document.createElement("span");
    const kind = fileKind(path);
    mark.className = `file-kind ${kind.className}`;
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = kind.label;
    return mark;
  }

  function renderTreeNode(entry, depth = 0) {
    const wrapper = document.createElement("div");
    wrapper.className = "tree-node";
    const row = document.createElement("div");
    row.className = "tree-row-wrap";

    const main = document.createElement("button");
    main.className = `tree-row-main ${entry.type === "folder" ? "is-folder" : "is-file"}${(entry.type === "folder" ? entry.path === state.currentPath : entry.path === state.selectedPath) ? " is-current" : ""}`;
    main.style.paddingLeft = `${6 + depth * 13}px`;
    main.type = "button";
    main.setAttribute("role", "treeitem");
    main.setAttribute("aria-level", String(depth + 1));
    if (entry.type === "file" && entry.path === state.selectedPath) main.setAttribute("aria-current", "page");
    main.dataset.action = entry.type === "folder" ? "folder" : "open-file";
    main.dataset.path = entry.path;

    if (entry.type === "folder") {
      const expanded = state.expanded.has(entry.path);
      main.setAttribute("aria-expanded", String(expanded));
      main.setAttribute("aria-label", `${expanded ? "收起" : "展开"} ${entry.path}`);
      const caret = document.createElement("span");
      caret.className = "tree-caret";
      caret.setAttribute("aria-hidden", "true");
      caret.append(createIcon(expanded ? "chevron-down" : "chevron-right"));
      const icon = document.createElement("span");
      icon.className = "tree-folder-mark";
      icon.setAttribute("aria-hidden", "true");
      icon.append(createIcon(expanded ? "folder-open" : "folder"));
      const label = document.createElement("span");
      label.className = "tree-label";
      label.textContent = entry.name;
      main.append(caret, icon, label);
      row.append(main);
      wrapper.append(row);
      if (expanded) {
        const group = document.createElement("div");
        group.className = "tree-subgroup";
        group.setAttribute("role", "group");
        for (const child of sortedEntries(entry.children || [])) group.append(renderTreeNode(child, depth + 1));
        if (state.liveRepo) {
          const directory = state.directories.get(entry.path);
          if (!directory || directory.status !== "ready") {
            const status = document.createElement("button");
            status.type = "button";
            status.className = "text-button directory-status";
            status.textContent = directory?.error || "正在加载目录…";
            status.disabled = directory?.status !== "error";
            status.dataset.action = "retry-directory";
            status.dataset.path = entry.path;
            group.append(status);
          } else if (!entry.children.length) group.append(createEmptyOption("空目录"));
        }
        wrapper.append(group);
      }
      return wrapper;
    }

    main.setAttribute("aria-label", `在主页面打开 ${entry.path}`);
    main.append(createFileMark(entry.path));
    const label = document.createElement("span");
    label.className = "tree-label";
    label.textContent = entry.name;
    main.append(label);
    row.append(main, createFileActions(entry.path));
    wrapper.append(row);
    return wrapper;
  }

  function createFileActions(path) {
    const actions = document.createElement("span");
    actions.className = "file-actions";
    actions.append(createStarButton(path));
    for (const [action, label, icon] of [["open-raw", "在新标签页打开 Raw 文件", "external"], ["download-file", "下载文件", "download"]]) {
      const button = document.createElement("button");
      button.className = "file-action";
      button.type = "button";
      button.dataset.action = action;
      button.dataset.path = path;
      if (state.liveRepo) {
        const entry = findEntry(path) || state.paths?.find((item) => item.path === path);
        button.disabled = entry?.type === "submodule";
      }
      button.setAttribute("aria-label", `${label} ${path}`);
      button.title = label;
      button.append(createIcon(icon));
      actions.append(button);
    }
    return actions;
  }
  function createStarButton(path) {
    const button = document.createElement("button");
    const saved = state.favorites.has(`${state.repoId}:${path}`);
    button.className = "star-action";
    button.type = "button";
    button.dataset.action = "star-file";
    button.dataset.path = path;
    button.setAttribute("aria-label", saved ? `取消收藏 ${path}` : `收藏 ${path}`);
    button.setAttribute("aria-pressed", String(saved));
    button.title = saved ? "取消收藏" : "收藏文件";
    button.append(createIcon("star"));
    return button;
  }

  function currentFolderLabel() {
    return state.currentPath ? state.currentPath.split("/").at(-1) : "仓库根目录";
  }

  function renderBreadcrumbs() {
    const root = $("#breadcrumbs");
    root.replaceChildren();
    const parts = state.currentPath ? state.currentPath.split("/") : [];
    const entries = [{ label: "根目录", path: "" }];
    let accumulated = "";
    for (const part of parts) {
      accumulated = accumulated ? `${accumulated}/${part}` : part;
      entries.push({ label: part, path: accumulated });
    }
    entries.forEach((entry, index) => {
      if (index > 0) {
        const separator = document.createElement("span");
        separator.className = "breadcrumb-separator";
        separator.setAttribute("aria-hidden", "true");
        separator.textContent = "/";
        root.append(separator);
      }
      const button = document.createElement("button");
      button.className = `breadcrumb-button${index === entries.length - 1 ? " current" : ""}`;
      button.type = "button";
      button.dataset.action = "breadcrumb";
      button.dataset.path = entry.path;
      button.setAttribute("aria-current", index === entries.length - 1 ? "location" : "false");
      button.textContent = entry.label;
      root.append(button);
    });
    $("#tree-count").textContent = state.query ? "" : state.liveRepo ? `已加载 ${collectFiles().length} 个文件` : `${collectFiles().length} 个文件`;
  }

  function renderTree() {
    renderBreadcrumbs();
    const treeList = $("#tree-list");
    const empty = $("#tree-empty");
    const query = state.query.trim().toLocaleLowerCase();
    if (state.liveRepo && state.liveStatus !== "ready") {
      treeList.replaceChildren();
      treeList.hidden = true;
      empty.hidden = false;
      $("#tree-empty-title").textContent = state.liveStatus === "error" ? "无法加载文件树" : "正在加载文件树…";
      $("#tree-empty-message").textContent = state.liveError;
      $("#clear-search").textContent = "重新加载";
      return;
    }
    $("#clear-search").textContent = "清除搜索";
    if (query || (state.liveRepo && state.fileType !== "all")) {
      if (state.liveRepo && state.pathsStatus !== "ready") {
        treeList.replaceChildren();
        treeList.hidden = true;
        empty.hidden = false;
        $("#tree-empty-title").textContent = state.pathsStatus === "error" ? "无法搜索文件路径" : "正在读取文件路径…";
        $("#tree-empty-message").textContent = state.pathsError || "只读取目录索引，不下载文件内容；大仓库可能需要更长时间。";
        $("#clear-search").textContent = state.pathsStatus === "error" ? "重试搜索" : "清除搜索";
        return;
      }
      const results = (state.liveRepo ? state.paths : collectFiles()).filter((entry) => {
        if (!state.showHidden && entry.path.split("/").some((part) => part.startsWith("."))) return false;
        if (state.scope === "current" && state.currentPath && !entry.path.startsWith(`${state.currentPath}/`)) return false;
        const kind = fileKind(entry.path);
        if (state.fileType !== "all" && kind.category !== state.fileType) return false;
        const searchable = `${entry.name} ${entry.path}`.toLocaleLowerCase();
        return searchable.includes(query);
      }).sort((a, b) => {
        const aName = a.name.toLocaleLowerCase().startsWith(query) ? 0 : 1;
        const bName = b.name.toLocaleLowerCase().startsWith(query) ? 0 : 1;
        return aName - bName || a.path.localeCompare(b.path, "zh-CN");
      });
      treeList.replaceChildren();
      $("#tree-count").textContent = `${results.length} 个结果`;
      empty.hidden = results.length > 0;
      treeList.hidden = results.length === 0;
      if (results.length === 0) {
        $("#tree-empty-title").textContent = "没有找到匹配文件";
        $("#tree-empty-message").textContent = state.scope === "current" && state.currentPath
          ? `在“${currentFolderLabel()}”目录中没有匹配结果；可以改为搜索整个仓库。`
          : "试试更短的文件名，或切换文件类型。";
        return;
      }
      const group = document.createElement("div");
      group.className = "tree-search-results";
      group.setAttribute("role", "list");
      results.forEach((entry) => group.append(renderSearchResult(entry)));
      treeList.append(group);
      return;
    }

    treeList.hidden = false;
    empty.hidden = true;
    treeList.replaceChildren();
    const group = document.createElement("div");
    group.setAttribute("role", "tree");
    group.setAttribute("aria-label", `${currentRepo().owner}/${currentRepo().name} 文件`);
    for (const entry of sortedEntries(currentRepo().tree)) group.append(renderTreeNode(entry));
    treeList.append(group);
    if (state.liveRepo && !currentRepo().tree.length) {
      empty.hidden = false;
      $("#tree-empty-title").textContent = "仓库为空";
      $("#tree-empty-message").textContent = "当前仓库还没有可浏览的文件。";
    }
  }

  function renderSearchResult(entry) {
    const row = document.createElement("div");
    row.className = "tree-row-wrap search-result-row";
    row.setAttribute("role", "listitem");
    const main = document.createElement("button");
    main.className = "tree-row-main is-file";
    main.type = "button";
    main.dataset.action = "open-file";
    main.dataset.path = entry.path;
    main.setAttribute("aria-label", `在主页面打开 ${entry.path}`);
    main.append(createFileMark(entry.path));
    const copy = document.createElement("span");
    copy.className = "result-copy";
    const name = document.createElement("strong");
    name.className = "tree-label";
    name.textContent = entry.name;
    const path = document.createElement("small");
    path.textContent = state.liveRepo ? `${currentRepo().repositoryPath} · ${state.ref} · ${entry.path}` : entry.path;
    copy.append(name, path);
    main.append(copy);
    row.append(main, createFileActions(entry.path));
    return row;
  }

  function renderActivity() {
    const saved = state.view === "saved";
    $("#activity-title").textContent = saved ? "收藏的文件" : "最近打开";
    $("#activity-subtitle").textContent = saved ? "收藏只保存在本机" : "按最近打开时间排列";
    $("#clear-activity").hidden = saved ? ![...state.favorites].some((key) => key.startsWith(`${state.repoId}:`)) : state.recent.filter((item) => item.repoId === state.repoId).length === 0;
    const list = $("#activity-list");
    list.replaceChildren();
    const items = saved
      ? [...state.favorites].filter((key) => key.startsWith(`${state.repoId}:`)).map((key) => ({ repoId: state.repoId, path: key.slice(state.repoId.length + 1), label: "已收藏" }))
      : state.recent.filter((item) => item.repoId === state.repoId);
    const empty = $("#activity-empty");
    empty.hidden = items.length > 0;
    $("#activity-empty-title").textContent = saved ? "还没有收藏文件" : "还没有最近记录";
    $("#activity-empty-icon").replaceChildren(createIcon(saved ? "star" : "clock"));
    $("#activity-empty-message").textContent = saved ? "在文件旁点星标，常用文件会留在这里。" : "打开一个文件后，它会出现在这里。";
    for (const item of items) {
      const row = document.createElement("div");
      row.className = "activity-item";
      const open = document.createElement("button");
      open.className = "activity-open";
      open.type = "button";
      open.dataset.action = "open-file";
      open.dataset.path = item.path;
      open.append(createFileMark(item.path));
      const copy = document.createElement("span");
      copy.className = "activity-copy";
      const name = document.createElement("strong");
      name.textContent = item.path.split("/").at(-1);
      const path = document.createElement("small");
      path.textContent = item.path;
      copy.append(name, path);
      open.append(copy);
      row.append(open, createFileActions(item.path));
      list.append(row);
    }
  }

  function currentFile() {
    return collectFiles().find((entry) => entry.path === state.selectedPath);
  }

  function renderHostPage() {
    const repo = currentRepo();
    const providerMark = repo.provider === "GitLab" ? "GL" : "GH";
    $("#host-address").textContent = `${repo.host} / ${repo.owner} / ${repo.name}`;
    $("#host-repo-mark").textContent = providerMark;
    $("#host-owner").textContent = repo.owner;
    const hostTabs = repo.provider === "GitLab" ? ["Repository", "Issues", "Merge requests", "CI/CD"] : ["Code", "Issues", "Pull requests", "Actions"];
    document.querySelectorAll(".host-tabs span").forEach((tab, index) => { tab.textContent = hostTabs[index]; });
    $("#host-repo-name").textContent = repo.name;

    const entry = currentFile();
    $("#host-hint").textContent = entry
      ? `已在主页面打开 ${entry.name}；侧栏位于页面${state.position === "left" ? "左侧" : "右侧"}。`
      : `从侧栏选择文件，内容会在主页面打开；侧栏位于页面${state.position === "left" ? "左侧" : "右侧"}。`;
    $("#host-file-content").hidden = !entry;
    $("#host-empty").hidden = Boolean(entry);
    if (!entry) return;

    const info = fileKind(entry.path);
    const addressPath = repo.provider === "GitLab" ? ` / - / blob / ${state.ref} / ${entry.path}` : ` / blob / ${state.ref} / ${entry.path}`;
    $("#host-address").textContent += addressPath;
    $("#host-file-badge").textContent = info.label;
    $("#host-file-badge").className = `host-file-badge ${info.className}`;
    $("#host-file-name").textContent = entry.name;
    $("#host-file-meta").textContent = `${info.language} · ${formatSize(entry.path)} · ${state.ref}`;

    const path = $("#host-file-path");
    path.replaceChildren();
    const segments = entry.path.split("/");
    segments.forEach((segment, index) => {
      if (index > 0) {
        const separator = document.createElement("b");
        separator.textContent = "/";
        path.append(separator);
      }
      const part = document.createElement(index === segments.length - 1 ? "strong" : "span");
      part.textContent = segment;
      path.append(part);
    });

    const container = $("#host-code");
    container.replaceChildren();
    getSnippet(entry.path).forEach((text, index) => {
      const line = document.createElement("div");
      line.className = "host-line";
      const number = document.createElement("span");
      number.className = "host-line-number";
      number.textContent = String(index + 1);
      const code = document.createElement("code");
      code.className = "host-line-code";
      appendHighlighted(code, text);
      line.append(number, code);
      container.append(line);
    });
  }

  function getSnippet(path) {
    if (snippets[path]) return snippets[path];
    const kind = fileKind(path);
    if (kind.category === "docs") return [
      `# ${path.split("/").at(-1).replace(/\.md$/i, "")}`,
      "",
      "This file is shown with local sample content.",
      "",
      "Use the repository page to inspect the real file.",
    ];
    if (kind.category === "config") return ["{", '  "example": true,', '  "source": "local demo"', "}"];
    return [
      `// Local preview for ${path}`,
      "",
      "export function openRepositoryFile(path: string): void {",
      "  if (!path.trim()) return;",
      "  console.info('Open file', path);",
      "}",
    ];
  }

  function appendHighlighted(container, text) {
    const tokens = /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:import|export|from|const|let|return|class|function|async|await|if|new|readonly|private|public|interface|type|def|module|end|true|false)\b)/g;
    let cursor = 0;
    for (const match of text.matchAll(tokens)) {
      if (match.index > cursor) container.append(document.createTextNode(text.slice(cursor, match.index)));
      const token = document.createElement("span");
      token.className = match[0].startsWith("//") || match[0].startsWith("#")
        ? "syntax-comment"
        : /^["'`]/.test(match[0])
          ? "syntax-string"
          : "syntax-keyword";
      token.textContent = match[0];
      container.append(token);
      cursor = match.index + match[0].length;
    }
    if (cursor < text.length) container.append(document.createTextNode(text.slice(cursor)));
  }

  function renderPageContext() {
    const context = state.pageContext;
    document.documentElement.dataset.theme = state.theme === "system" ? (systemTheme.matches ? "dark" : "light") : state.theme;
    if (context.status === "supported") {
      document.documentElement.dataset.provider = context.provider === "GitLab" ? "gitlab" : "github";
    } else {
      delete document.documentElement.dataset.provider;
    }
    const mark = $("#page-context-mark");
    const repository = $("#page-context-repository");
    const detail = $("#page-context-detail");
    $("#page-context").hidden = false;
    mark.classList.toggle("gitlab", context.provider === "GitLab");

    if (context.status === "loading") {
      mark.textContent = "…";
      $("#page-context-state").textContent = "正在识别当前标签页…";
      repository.textContent = "";
      detail.textContent = "";
      return;
    }

    if (context.status !== "supported") {
      mark.textContent = "?";
      $("#page-context-state").textContent = context.reason === "unavailable" ? "无法读取当前标签页" : "当前页面不是受支持的仓库页面";
      repository.textContent = "";
      detail.textContent = context.reason === "unsupported-host"
        ? "支持 github.com、gitlab.com；自建 GitLab 请先在顶部“平台账户”中添加并允许主机访问。"
        : "打开 GitHub 或 GitLab 仓库页面后，这里会显示仓库和路径。";
      return;
    }

    mark.textContent = context.provider === "GitLab" ? "GL" : "GH";
    $("#page-context-state").textContent = "已识别当前仓库";
    repository.textContent = context.repositoryPath;
    const location = context.ref
      ? `${context.ref}${context.filePath ? ` / ${context.filePath}` : ""}`
      : context.view === "repository" ? "仓库页面" : "未识别分支或文件路径";
    $("#page-context-state").textContent = state.liveStatus === "error" ? "无法读取仓库" : "正在读取仓库…";
    const access = state.liveRepo?.authenticated ? "已授权访问" : "匿名读取公共仓库";
    detail.textContent = state.liveError || `${context.provider} · ${context.host} · ${location}。${access}，不使用登录 Cookie。`;
  }

  function applyPageContext(context, updatedAt = 0) {
    if (updatedAt && updatedAt < state.pageContextUpdatedAt) return;
    if (updatedAt) state.pageContextUpdatedAt = updatedAt;
    const next = context?.status ? context : { status: "unsupported", reason: "unavailable" };
    const key = JSON.stringify(next);
    if (key === contextKey) return;
    contextKey = key;
    const previous = state.pageContext;
    state.pageContext = next;
    const sameRepository = next.status === "supported" && previous.tabId === next.tabId && previous.host === next.host && previous.repositoryPath === next.repositoryPath;
    if (sameRepository && state.liveRepo && state.liveStatus === "ready" && next.ref === state.ref) {
      if (next.view === "blob") state.selectedPath = next.filePath;
      render();
      return;
    }
    if (next.status !== "supported") {
      liveController?.abort();
      state.liveRepo = null;
      state.liveStatus = "idle";
      closePopovers();
      render();
      return;
    }
    void loadRepository();
  }

  function render() {
    const live = state.pageContext.status !== "demo";
    document.body.classList.toggle("context-aware", live);
    document.body.classList.toggle("live-ready", live && !!state.liveRepo);
    if (live && !state.liveRepo) {
      renderPageContext();
      $("#retry-repository").hidden = state.liveStatus !== "error";
      return;
    }
    $("#page-context").hidden = true;
    const repo = currentRepo();
    const sidebarLeft = state.position === "left";
    $(".workspace").classList.toggle("sidebar-left", sidebarLeft);
    document.body.classList.toggle("sidebar-left", sidebarLeft);
    document.documentElement.dataset.theme = state.theme === "system" ? (systemTheme.matches ? "dark" : "light") : state.theme;
    document.documentElement.dataset.provider = repo.provider === "GitLab" ? "gitlab" : "github";
    $("#position-select").value = state.position;
    $("#theme-select").value = state.theme;
    if (!live) renderHostPage();
    repoTrigger.disabled = live;
    $("#position-select").disabled = live;
    $("#position-select").title = live ? "浏览器侧栏位置请在浏览器设置中更改" : "";
    $("#repository-source").textContent = live ? (state.liveRepo?.authenticated ? "已授权仓库 · 只读" : "公共仓库 · 只读") : "本地演示数据";
    $("#connection-status").textContent = live ? (state.liveRepo?.authenticated ? "已授权访问" : "匿名访问") : "未连接 GitHub / GitLab";
    $("#provider-mark").textContent = repo.provider === "GitLab" ? "GL" : "GH";
    $("#provider-mark").classList.toggle("gitlab", repo.provider === "GitLab");
    $("#repo-host").textContent = `${repo.provider} · ${repo.host}`;
    $("#repo-label").textContent = `${repo.owner} / ${repo.name}`;
    $("#ref-name").textContent = state.ref;
    $("#ref-kind").textContent = state.refKind === "tag" ? "标签" : state.refKind === "commit" ? "提交" : "分支";
    $("#repo-star").setAttribute("aria-pressed", String(state.repoFavorites.has(state.repoId)));
    $("#repo-star").setAttribute("aria-label", state.repoFavorites.has(state.repoId) ? "取消收藏仓库" : "收藏仓库");
    $("#saved-count").textContent = String([...state.favorites].filter((key) => key.startsWith(`${state.repoId}:`)).length);
    $("#show-hidden").checked = state.showHidden;
    $("#sort-label").textContent = state.sortMode === "folders-first" ? "文件夹优先" : "名称排序";
    $("#density-label").textContent = state.compact ? "紧凑" : "舒适";
    panel.classList.toggle("compact-rows", state.compact);

    document.querySelectorAll(".view-tab").forEach((tab) => {
      const active = tab.dataset.view === state.view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    $("#tree-view").hidden = state.view !== "files";
    $("#activity-view").hidden = state.view === "files";
    if (state.view === "files") renderTree();
    else renderActivity();
  }

  async function openFile(path) {
    if (state.liveRepo) {
      if (state.liveStatus !== "ready") { showToast("请等待当前版本加载完成。"); return; }
      try {
        const tab = await chrome.tabs.get(state.pageContext.tabId);
        const context = parseRepositoryContext(tab.url || tab.pendingUrl, { gitlabHosts: gitlabInstances.map((instance) => instance.host) });
        if (context.host !== state.pageContext.host || context.repositoryPath !== state.pageContext.repositoryPath) {
          showToast("仓库页面已变化，请在当前仓库重新选择文件。");
          return;
        }
        const entry = findEntry(path) || state.paths?.find((item) => item.path === path);
        const url = entry?.type === "submodule" ? buildFileUrl(path).replace("/blob/", "/tree/") : buildFileUrl(path);
        await chrome.tabs.update(tab.id, { url });
      } catch {
        showToast("无法打开原仓库标签页，请重新打开侧栏。");
        return;
      }
    }
    state.selectedPath = path;
    state.recent = [
      { repoId: state.repoId, path, label: "刚刚打开" },
      ...state.recent.filter((item) => !(item.repoId === state.repoId && item.path === path)),
    ].slice(0, 30);
    saveState();
    render();
    [...document.querySelectorAll('[data-action="open-file"]')]
      .find((button) => button.dataset.path === path)?.focus();
  }

  function toggleFavorite(path) {
    const key = `${state.repoId}:${path}`;
    if (state.favorites.has(key)) state.favorites.delete(key);
    else state.favorites.add(key);
    saveState();
    render();
  }

  function setRepo(repoId) {
    state.repoId = repoId;
    state.ref = repositories[repoId].defaultRef;
    state.refKind = "branch";
    state.currentPath = "";
    state.selectedPath = "";
    state.view = "files";
    state.query = "";
    state.scope = "repo";
    state.fileType = "all";
    state.expanded = new Set();
    closePopovers();
    fileSearch.value = "";
    $("#scope-select").value = "repo";
    $("#type-select").value = "all";
    render();
  }

  function toggleFolder(path) {
    if (state.expanded.has(path)) state.expanded.delete(path);
    else state.expanded.add(path);
    state.currentPath = path;
    if (state.liveRepo && state.expanded.has(path)) void loadDirectory(path);
    render();
  }

  function closePopovers() {
    for (const [popover, trigger] of [[repoPopover, repoTrigger], [refPopover, refTrigger], [morePopover, moreButton]]) {
      popover.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
    }
  }

  function togglePopover(popover, trigger) {
    const shouldOpen = popover.hidden;
    closePopovers();
    popover.hidden = !shouldOpen;
    trigger.setAttribute("aria-expanded", String(shouldOpen));
    if (shouldOpen) {
      const input = popover.querySelector("input[type=search]");
      if (input) {
        input.value = "";
        input.focus();
      }
    }
  }

  function renderRepoOptions(query = "") {
    const list = $("#repo-options");
    list.replaceChildren();
    const normalized = query.trim().toLocaleLowerCase();
    const options = Object.values(repositories).filter((repo) => `${repo.owner}/${repo.name} ${repo.provider} ${repo.host}`.toLocaleLowerCase().includes(normalized));
    for (const repo of options) {
      const button = document.createElement("button");
      button.className = "popover-option";
      button.type = "button";
      button.dataset.repoId = repo.id;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(repo.id === state.repoId));
      const mark = document.createElement("span");
      mark.className = `provider-mark${repo.provider === "GitLab" ? " gitlab" : ""}`;
      mark.textContent = repo.provider === "GitLab" ? "GL" : "GH";
      const copy = document.createElement("span");
      copy.className = "popover-option-copy";
      const title = document.createElement("strong");
      title.textContent = `${repo.owner} / ${repo.name}`;
      const subtitle = document.createElement("small");
      subtitle.textContent = `${repo.provider} · ${repo.host}`;
      copy.append(title, subtitle);
      const check = document.createElement("span");
      check.className = "option-check";
      check.textContent = repo.id === state.repoId ? "✓" : "";
      button.append(mark, copy, check);
      list.append(button);
    }
    if (options.length === 0) list.append(createEmptyOption("没有匹配的示例仓库"));
  }

  function renderRefOptions() {
    const list = $("#ref-options");
    list.replaceChildren();
    const query = state.refSearch.trim().toLocaleLowerCase();
    const refs = currentRepo().refs.filter((ref) => ref.type === state.refPickerType && ref.name.toLocaleLowerCase().includes(query));
    for (const ref of refs) {
      const button = document.createElement("button");
      button.className = "popover-option";
      button.type = "button";
      button.dataset.refName = ref.name;
      button.dataset.refKind = ref.type;
      button.dataset.refSha = ref.sha;
      button.setAttribute("role", "option");
      const copy = document.createElement("span");
      copy.className = "popover-option-copy";
      const title = document.createElement("strong");
      title.textContent = ref.name;
      copy.append(title);
      const check = document.createElement("span");
      check.className = "option-check";
      check.textContent = ref.name === state.ref && ref.type === state.refKind ? "✓" : "";
      button.setAttribute("aria-selected", String(ref.name === state.ref && ref.type === state.refKind));
      button.append(copy, check);
      list.append(button);
    }
    if (refs.length === 0) list.append(createEmptyOption(state.refsStatus === "loading" ? "正在加载版本…" : "没有匹配的版本"));
    if (state.liveRepo && (state.refsNext[state.refPickerType] || state.refsError)) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "text-button";
      more.dataset.loadRefs = "true";
      more.disabled = state.refsStatus === "loading";
      more.textContent = state.refsError || (state.refsStatus === "loading" ? "正在加载…" : "加载更多版本");
      list.append(more);
    }
  }

  function createEmptyOption(message) {
    const empty = document.createElement("div");
    empty.className = "popover-empty";
    empty.textContent = message;
    return empty;
  }

  async function backgroundRequest(type, detail = {}) {
    if (!globalThis.chrome?.runtime?.sendMessage) throw new Error("授权登录只能在已安装的浏览器扩展中使用。");
    const result = await chrome.runtime.sendMessage({ type, ...detail });
    if (result?.error) throw new Error(result.error);
    return result;
  }

  function platformFetch(context) {
    return async (url, options = {}) => {
      options.signal?.throwIfAborted();
      const result = await backgroundRequest("PLATFORM_FETCH", {
        provider: context.provider,
        host: context.host,
        url: String(url),
        init: { method: options.method || "GET", headers: [...new Headers(options.headers || {})] },
      });
      options.signal?.throwIfAborted();
      const body = result.base64 ? Uint8Array.from(atob(result.body), (character) => character.charCodeAt(0)) : result.body;
      return new Response(body, { status: result.status, statusText: result.statusText, headers: result.headers });
    };
  }

  function updateAuthView(provider, status, host = "") {
    const key = authKey(provider, host);
    status = { ...authStatuses.get(key), ...status };
    authStatuses.set(key, status);
    const row = host && provider === "GitLab" ? [...document.querySelectorAll(".gitlab-instance-row")].find((item) => item.dataset.instanceHost === host) : null;
    const statusElement = row?.querySelector("[data-instance-status]") || $(`#${provider.toLowerCase()}-auth-status`);
    const loginButton = row?.querySelector("[data-auth-provider]") || document.querySelector(`[data-auth-provider="${provider}"]:not([data-auth-host])`);
    const signOutButton = row?.querySelector("[data-signout-provider]") || document.querySelector(`[data-signout-provider="${provider}"]:not([data-auth-host])`);
    const authorized = Boolean(status.authorized);
    const configured = Boolean(status.configured);
    if (statusElement) statusElement.textContent = authorized ? "已连接；令牌保存在此浏览器。" : status.pending ? "等待你在平台完成授权…" : configured ? "未连接" : "登录应用尚未配置；公共仓库仍可匿名浏览。";
    if (loginButton) {
      loginButton.textContent = authorized ? `重新登录 ${host || provider}` : `使用 ${host || provider} 登录`;
      loginButton.disabled = !configured;
    }
    if (signOutButton) signOutButton.hidden = !authorized;
  }

  function nextAuthFlow(key) {
    const flow = (authFlowIds.get(key) || 0) + 1;
    authFlowIds.set(key, flow);
    return flow;
  }

  function renderGitLabInstances() {
    const list = $("#gitlab-instance-list");
    list.replaceChildren();
    if (!gitlabInstances.length) {
      const empty = document.createElement("p");
      empty.className = "instance-empty";
      empty.textContent = "尚未添加自建 GitLab。";
      list.append(empty);
      return;
    }
    for (const instance of gitlabInstances) {
      const row = document.createElement("div");
      row.className = "gitlab-instance-row";
      row.dataset.instanceHost = instance.host;
      const details = document.createElement("div");
      details.className = "gitlab-instance-details";
      const host = document.createElement("strong");
      host.textContent = instance.host;
      const status = document.createElement("p");
      status.dataset.instanceStatus = "";
      status.setAttribute("role", "status");
      const appLink = document.createElement("a");
      appLink.href = `${instance.origin}/-/profile/applications`;
      appLink.target = "_blank";
      appLink.rel = "noopener noreferrer";
      appLink.textContent = "OAuth 应用设置";
      details.append(host, status, appLink);
      const actions = document.createElement("div");
      actions.className = "gitlab-instance-actions";
      const login = document.createElement("button");
      login.className = "text-button";
      login.type = "button";
      login.dataset.authProvider = "GitLab";
      login.dataset.authHost = instance.host;
      const signOut = document.createElement("button");
      signOut.className = "text-button auth-signout";
      signOut.type = "button";
      signOut.dataset.signoutProvider = "GitLab";
      signOut.dataset.authHost = instance.host;
      signOut.textContent = "移除本机授权";
      signOut.hidden = true;
      const remove = document.createElement("button");
      remove.className = "text-button instance-remove";
      remove.type = "button";
      remove.dataset.removeGitlabHost = instance.host;
      remove.textContent = "移除实例";
      actions.append(login, signOut, remove);
      row.append(details, actions);
      list.append(row);
      updateAuthView("GitLab", authStatuses.get(authKey("GitLab", instance.host)) || { configured: true }, instance.host);
    }
  }

  async function refreshAuthView(provider, host = "") {
    const status = await backgroundRequest("AUTH_STATUS", { provider, host });
    updateAuthView(provider, status, host);
    if (status.pending) {
      const key = authKey(provider, host);
      activeAuth = { provider, host, key };
      $("#auth-device").hidden = false;
      $("#auth-device-message").textContent = `等待你在 ${host || provider} 页面确认授权…`;
      $("#auth-device-link").href = status.pending.verificationUrl;
      $("#auth-device-code").textContent = status.pending.userCode;
      if (!authTimers.has(key)) scheduleAuthorizationPoll(provider, host, status.pending.interval, status.pending.expiresAt);
    }
    return status;
  }

  function scheduleAuthorizationPoll(provider, host, interval, expiresAt) {
    const key = authKey(provider, host);
    clearTimeout(authTimers.get(key));
    authTimers.set(key, setTimeout(() => void pollAuthorization(provider, host, interval, expiresAt), interval * 1000));
  }

  async function pollAuthorization(provider, host, interval, expiresAt) {
    const key = authKey(provider, host);
    authTimers.delete(key);
    const flow = authFlowIds.get(key);
    if (Date.now() >= expiresAt) {
      await backgroundRequest("AUTH_CANCEL", { provider, host });
      updateAuthView(provider, { authorized: false, pending: null }, host);
      if (activeAuth?.key === key) activeAuth = null;
      $("#auth-device-message").textContent = "授权码已过期，请重新登录。";
      return;
    }
    try {
      const result = await backgroundRequest("AUTH_POLL", { provider, host });
      if (flow !== authFlowIds.get(key)) return;
      if (result.pending) {
        const nextInterval = result.interval || interval;
        $("#auth-device-message").textContent = `等待你在 ${host || provider} 页面确认授权…`;
        scheduleAuthorizationPoll(provider, host, nextInterval, expiresAt);
        return;
      }
      $("#auth-device").hidden = true;
      if (activeAuth?.key === key) activeAuth = null;
      await refreshAuthView(provider, host);
      showToast(`${host || provider} 已连接`);
      if (state.pageContext.status === "supported" && authKey(state.pageContext.provider, state.pageContext.host) === key) void loadRepository();
    } catch (error) {
      if (flow !== authFlowIds.get(key)) return;
      $("#auth-device-message").textContent = error.message;
      updateAuthView(provider, { authorized: Boolean(authStatuses.get(key)?.authorized) }, host);
    }
  }

  function showToast(message) {
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label}已复制`);
    } catch {
      showToast("浏览器未允许复制，请检查剪贴板权限。");
    }
  }

  function buildFileUrl(path) {
    if (state.liveRepo) return state.liveClient.buildFileUrl(state.ref, path);
    const repo = currentRepo();
    const encodedRef = encodeURIComponent(state.ref);
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    return repo.provider === "GitLab"
      ? `${repo.webUrl}/-/blob/${encodedRef}/${encodedPath}`
      : `${repo.webUrl}/blob/${encodedRef}/${encodedPath}`;
  }

  function buildRawFileUrl(path) {
    if (state.liveRepo) return state.liveClient.buildRawUrl(state.ref, path);
    const repo = currentRepo();
    const encodedRef = encodeURIComponent(state.ref);
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    return repo.provider === "GitLab"
      ? `${repo.webUrl}/-/raw/${encodedRef}/${encodedPath}`
      : `https://raw.githubusercontent.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/${encodedRef}/${encodedPath}`;
  }

  async function downloadFile(path) {
    const filename = path.split("/").at(-1);
    try {
      if (state.liveRepo && state.liveStatus !== "ready") { showToast("请等待当前版本加载完成。"); return; }
      let blob;
      if (state.liveRepo) blob = await state.liveClient.downloadFile(state.refSha, path, { signal: liveController.signal });
      else {
        const response = await fetch(buildRawFileUrl(path));
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        blob = await response.blob();
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`已开始下载 ${link.download}`);
    } catch (error) {
      if (error.name !== "AbortError") showToast(state.liveRepo ? error.message : "下载失败：平台未能提供此文件，请重试或打开 Raw 文件。");
    }
  }

  function chooseRef(name, kind, sha) {
    if (state.liveRepo) {
      closePopovers();
      void loadVersion(sha, kind, state.currentPath, false, false, name);
      return;
    }
    state.ref = name;
    state.refKind = kind;
    closePopovers();
    render();
    showToast(`已切换到${kind === "tag" ? "标签" : "分支"} ${name}（示例版本）`);
  }

  repoTrigger.addEventListener("click", () => {
    togglePopover(repoPopover, repoTrigger);
    renderRepoOptions();
  });
  refTrigger.addEventListener("click", () => {
    state.refPickerType = "branch";
    state.refSearch = "";
    document.querySelectorAll("[data-ref-type]").forEach((tab) => {
      const active = tab.dataset.refType === "branch";
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    renderRefOptions();
    togglePopover(refPopover, refTrigger);
    if (state.liveRepo && !currentRepo().refs.some((ref) => ref.type === "branch")) void loadRefs();
  });
  moreButton.addEventListener("click", () => togglePopover(morePopover, moreButton));

  $("#repo-search").addEventListener("input", (event) => renderRepoOptions(event.target.value));
  $("#ref-search").addEventListener("input", (event) => {
    state.refSearch = event.target.value;
    renderRefOptions();
  });
  $("#repo-options").addEventListener("click", (event) => {
    const option = event.target.closest("[data-repo-id]");
    if (option) setRepo(option.dataset.repoId);
  });
  $("#ref-options").addEventListener("click", (event) => {
    if (event.target.closest("[data-load-refs]")) void loadRefs();
    const option = event.target.closest("[data-ref-name]");
    if (option) chooseRef(option.dataset.refName, option.dataset.refKind, option.dataset.refSha);
  });
  document.querySelectorAll("[data-ref-type]").forEach((tab) => tab.addEventListener("click", () => {
    state.refPickerType = tab.dataset.refType;
    if (state.liveRepo && !currentRepo().refs.some((ref) => ref.type === state.refPickerType)) void loadRefs();
    document.querySelectorAll("[data-ref-type]").forEach((item) => {
      const active = item === tab;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-selected", String(active));
    });
    renderRefOptions();
  }));

  fileSearch.addEventListener("input", (event) => {
    state.query = event.target.value;
    state.view = "files";
    if (state.pathsStatus === "error") state.pathsStatus = "idle";
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void loadSearchPaths(), 250);
    render();
  });
  $("#scope-select").addEventListener("change", (event) => { state.scope = event.target.value; render(); });
  $("#type-select").addEventListener("change", (event) => {
    state.fileType = event.target.value;
    if (state.pathsStatus === "error") state.pathsStatus = "idle";
    void loadSearchPaths();
    render();
  });
  $("#show-hidden").addEventListener("change", (event) => {
    state.showHidden = event.target.checked;
    saveState();
    render();
  });

  $("#position-select").addEventListener("change", (event) => {
    const position = event.target.value === "left" ? "left" : "right";
    const update = () => {
      state.position = position;
      saveState();
      render();
      showToast(`侧栏已移到页面${state.position === "left" ? "左侧" : "右侧"}。`);
    };
    if (document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.startViewTransition(update);
    } else {
      update();
    }
  });
  $("#theme-select").addEventListener("change", (event) => {
    state.theme = ["system", "light", "dark"].includes(event.target.value) ? event.target.value : "system";
    saveState();
    render();
  });
  systemTheme.addEventListener("change", () => {
    if (state.theme === "system") render();
  });

  $("#sort-button").addEventListener("click", () => {
    state.sortMode = state.sortMode === "folders-first" ? "name" : "folders-first";
    saveState();
    render();
  });
  $("#density-button").addEventListener("click", () => {
    state.compact = !state.compact;
    saveState();
    render();
  });

  document.querySelectorAll(".view-tab").forEach((tab) => tab.addEventListener("click", () => {
    state.view = tab.dataset.view;
    render();
  }));

  $("#tree-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    if (button.dataset.action === "folder") toggleFolder(button.dataset.path);
    if (button.dataset.action === "retry-directory") void loadDirectory(button.dataset.path);
    if (button.dataset.action === "open-file") openFile(button.dataset.path);
    if (button.dataset.action === "star-file") toggleFavorite(button.dataset.path);
    if (button.dataset.action === "open-raw") window.open(buildRawFileUrl(button.dataset.path), "_blank", "noopener,noreferrer");
    if (button.dataset.action === "download-file") downloadFile(button.dataset.path);
  });
  $("#activity-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    if (button.dataset.action === "open-file") openFile(button.dataset.path);
    if (button.dataset.action === "star-file") toggleFavorite(button.dataset.path);
    if (button.dataset.action === "open-raw") window.open(buildRawFileUrl(button.dataset.path), "_blank", "noopener,noreferrer");
    if (button.dataset.action === "download-file") downloadFile(button.dataset.path);
  });
  $("#breadcrumbs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-action=breadcrumb]");
    if (!button) return;
    state.currentPath = button.dataset.path;
    render();
  });
  $("#clear-search").addEventListener("click", () => {
    if (state.liveRepo && state.liveStatus === "error") { void loadVersion(state.refSha, state.refKind, "", false, false, state.ref); return; }
    if (state.liveRepo && state.pathsStatus === "error") { state.pathsStatus = "idle"; void loadSearchPaths(); return; }
    fileSearch.value = "";
    state.query = "";
    render();
    fileSearch.focus();
  });
  $("#clear-activity").addEventListener("click", () => {
    if (state.view === "recent") state.recent = state.recent.filter((item) => item.repoId !== state.repoId);
    else state.favorites = new Set([...state.favorites].filter((key) => !key.startsWith(`${state.repoId}:`)));
    saveState();
    render();
  });

  $("#repo-star").addEventListener("click", () => {
    if (state.repoFavorites.has(state.repoId)) state.repoFavorites.delete(state.repoId);
    else state.repoFavorites.add(state.repoId);
    saveState();
    render();
  });
  $("#host-copy-path").addEventListener("click", () => {
    if (state.selectedPath) copyText(state.selectedPath, "文件路径");
  });
  $("#host-copy-link").addEventListener("click", () => {
    if (state.selectedPath) copyText(buildFileUrl(state.selectedPath), state.liveRepo ? "文件链接" : "示例链接");
  });
  $("#host-open-source").addEventListener("click", () => {
    if (state.selectedPath) window.open(buildFileUrl(state.selectedPath), "_blank", "noopener,noreferrer");
  });

  document.addEventListener("click", (event) => {
    const inPopover = event.target.closest(".popover") || event.target.closest("#repo-trigger") || event.target.closest("#ref-trigger") || event.target.closest("#more-button");
    if (!inPopover) closePopovers();
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const editing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
    if ((event.key === "/" && !editing) || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")) {
      event.preventDefault();
      fileSearch.focus();
      fileSearch.select();
      return;
    }
    if (event.key === "Escape") {
      if (!repoPopover.hidden || !refPopover.hidden || !morePopover.hidden) {
        closePopovers();
        return;
      }
      if (state.query) {
        state.query = "";
        fileSearch.value = "";
        render();
      }
    }
  });

  $("#auth-settings-button").addEventListener("click", async () => {
    $("#auth-dialog").showModal();
    activeAuth = null;
    for (const [key, timer] of authTimers) {
      clearTimeout(timer);
      nextAuthFlow(key);
    }
    authTimers.clear();
    updateAuthView("GitHub", { configured: Boolean(AUTH_VARIABLES.GitHub.oauthClientId) });
    updateAuthView("GitLab", { configured: Boolean(AUTH_VARIABLES.GitLab.oauthClientId) });
    renderGitLabInstances();
    if (!globalThis.chrome?.runtime?.sendMessage) return;
    try {
      const result = await backgroundRequest("GITLAB_INSTANCE_LIST");
      gitlabInstances = result.instances;
      renderGitLabInstances();
      await Promise.all([
        refreshAuthView("GitHub"),
        refreshAuthView("GitLab"),
        ...gitlabInstances.map((instance) => refreshAuthView("GitLab", instance.host)),
      ]);
    } catch (error) {
      showToast(error.message);
    }
  });
  $("#close-auth").addEventListener("click", () => $("#auth-dialog").close());
  $("#auth-done").addEventListener("click", () => $("#auth-dialog").close());
  $("#auth-dialog").addEventListener("click", async (event) => {
    try {
    if (event.target === $("#auth-dialog")) {
      $("#auth-dialog").close();
      return;
    }
    const login = event.target.closest("[data-auth-provider]");
    if (login) {
      const provider = login.dataset.authProvider;
      const host = login.dataset.authHost || "";
      const key = authKey(provider, host);
      if (activeAuth && activeAuth.key !== key) {
        const previous = activeAuth;
        nextAuthFlow(previous.key);
        clearTimeout(authTimers.get(previous.key));
        authTimers.delete(previous.key);
        await backgroundRequest("AUTH_CANCEL", { provider: previous.provider, host: previous.host });
        updateAuthView(previous.provider, { authorized: Boolean(authStatuses.get(previous.key)?.authorized), pending: null }, previous.host);
        $("#auth-device").hidden = true;
        activeAuth = null;
      }
      const flow = nextAuthFlow(key);
      clearTimeout(authTimers.get(key));
      authTimers.delete(key);
      try {
        const pending = await backgroundRequest("AUTH_START", { provider, host });
        if (flow !== authFlowIds.get(key)) return;
        activeAuth = { provider, host, key };
        $("#auth-device").hidden = false;
        $("#auth-device-message").textContent = `请在 ${host || provider} 授权页面确认访问，然后回到此处。`;
        $("#auth-device-link").href = pending.verificationUrl;
        $("#auth-device-code").textContent = pending.userCode;
        await refreshAuthView(provider, host);
      } catch (error) {
        updateAuthView(provider, { configured: true }, host);
        const row = host ? [...document.querySelectorAll(".gitlab-instance-row")].find((item) => item.dataset.instanceHost === host) : null;
        (row?.querySelector("[data-instance-status]") || $(`#${provider.toLowerCase()}-auth-status`)).textContent = error.message;
      }
      return;
    }
    const signOut = event.target.closest("[data-signout-provider]");
    if (signOut) {
      const provider = signOut.dataset.signoutProvider;
      const host = signOut.dataset.authHost || "";
      const key = authKey(provider, host);
      nextAuthFlow(key);
      clearTimeout(authTimers.get(key));
      authTimers.delete(key);
      await backgroundRequest("AUTH_SIGN_OUT", { provider, host });
      if (activeAuth?.key === key) {
        activeAuth = null;
        $("#auth-device").hidden = true;
      }
      updateAuthView(provider, { authorized: false, pending: null }, host);
      showToast(`${host || provider} 本机令牌已移除；平台侧授权仍需在账号设置中撤销。`);
      if (state.pageContext.status === "supported" && authKey(state.pageContext.provider, state.pageContext.host) === key) void loadRepository();
      return;
    }
    const remove = event.target.closest("[data-remove-gitlab-host]");
    if (remove) {
      const host = remove.dataset.removeGitlabHost;
      const key = authKey("GitLab", host);
      try {
        nextAuthFlow(key);
        clearTimeout(authTimers.get(key));
        authTimers.delete(key);
        const instance = gitlabInstances.find((item) => item.host === host);
        const result = await backgroundRequest("GITLAB_INSTANCE_REMOVE", { origin: instance.origin });
        gitlabInstances = result.instances;
        authStatuses.delete(key);
        renderGitLabInstances();
        if (activeAuth?.key === key) {
          activeAuth = null;
          $("#auth-device").hidden = true;
        }
        showToast(`${host} 已从本机移除；平台侧授权仍需在 GitLab 账号中撤销。`);
        if (state.pageContext.status === "supported" && state.pageContext.provider === "GitLab" && state.pageContext.host === host) {
          const current = await backgroundRequest("GET_ACTIVE_REPOSITORY_CONTEXT");
          applyPageContext(current.context, current.updatedAt);
        }
      } catch (error) {
        showToast(error.message);
      }
    }
    } catch (error) {
      showToast(error.message);
    }
  });
  $("#gitlab-instance-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("#gitlab-instance-add");
    const status = $("#gitlab-instance-form-status");
    try {
      const instance = normalizeGitLabInstance($("#gitlab-instance-url").value);
      const clientId = normalizeGitLabApplicationId($("#gitlab-instance-client-id").value);
      if (!globalThis.chrome?.permissions?.request) throw new Error("添加自建 GitLab 需要在浏览器扩展侧栏中操作。");
      button.disabled = true;
      status.textContent = `请允许枝径访问 ${instance.hostname}；只会请求此主机权限。`;
      const granted = await chrome.permissions.request({ origins: [permissionPatternForGitLab(instance)] });
      if (!granted) throw new Error("浏览器未授予此 GitLab 主机权限；实例尚未添加。");
      const result = await backgroundRequest("GITLAB_INSTANCE_SAVE", { url: instance.origin, clientId });
      gitlabInstances = result.instances;
      $("#gitlab-instance-url").value = "";
      $("#gitlab-instance-client-id").value = "";
      status.textContent = "";
      renderGitLabInstances();
      await refreshAuthView("GitLab", instance.host);
      showToast(`${instance.host} 已添加；可以使用该实例登录。`);
      const current = await backgroundRequest("GET_ACTIVE_REPOSITORY_CONTEXT");
      applyPageContext(current.context, current.updatedAt);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  $("#auth-cancel").addEventListener("click", async () => {
    const active = activeAuth;
    if (active) {
      nextAuthFlow(active.key);
      clearTimeout(authTimers.get(active.key));
      authTimers.delete(active.key);
      await backgroundRequest("AUTH_CANCEL", { provider: active.provider, host: active.host });
      updateAuthView(active.provider, { authorized: Boolean(authStatuses.get(active.key)?.authorized), pending: null }, active.host);
    }
    $("#auth-device").hidden = true;
    if (activeAuth?.key === active?.key) activeAuth = null;
  });
  $("#help-button").addEventListener("click", () => $("#help-dialog").showModal());
  $("#close-help").addEventListener("click", () => $("#help-dialog").close());
  $("#help-done").addEventListener("click", () => $("#help-dialog").close());
  $("#help-dialog").addEventListener("click", (event) => {
    if (event.target === $("#help-dialog")) $("#help-dialog").close();
  });
  $("#shortcut-button").addEventListener("click", () => {
    fileSearch.focus();
    fileSearch.select();
  });

  $("#retry-repository").addEventListener("click", () => void loadRepository());

  async function loadRepository() {
    liveController?.abort();
    const controller = liveController = new AbortController();
    state.liveRepo = null;
    state.liveStatus = "loading";
    state.liveError = "";
    closePopovers();
    render();
    try {
      const auth = await backgroundRequest("AUTH_STATUS", { provider: state.pageContext.provider, host: state.pageContext.host });
      authStatuses.set(authKey(state.pageContext.provider, state.pageContext.host), auth);
      const client = createRepositoryClient(state.pageContext, { fetch: platformFetch(state.pageContext), auth: { authenticated: auth.authorized } });
      const repo = await client.getRepository({ signal: controller.signal });
      const location = repo.empty ? { ref: repo.defaultRef || "", kind: "branch", path: "" } : await client.resolveLocation(repo, state.pageContext, { signal: controller.signal });
      if (controller.signal.aborted) return;
      state.liveClient = client;
      state.liveRepo = { ...repo, refs: [], tree: [] };
      state.repoId = repo.id;
      state.view = "files";
      state.query = "";
      state.fileType = "all";
      state.scope = "repo";
      fileSearch.value = "";
      $("#type-select").value = "all";
      $("#scope-select").value = "repo";
      state.refsNext = { branch: 1, tag: 1 };
      state.refsStatus = "idle";
      state.refsError = "";
      await loadVersion(location.sha, location.kind, location.path, state.pageContext.view === "blob", repo.empty, location.ref);
    } catch (error) {
      if (controller.signal.aborted) return;
      state.liveStatus = "error";
      state.liveError = error.message;
      render();
    }
  }

  async function loadVersion(ref, kind, path = "", file = false, empty = false, label = ref) {
    liveController?.abort();
    const controller = liveController = new AbortController();
    state.ref = label;
    state.refKind = kind;
    state.refSha = ref;
    state.selectedPath = file ? path : "";
    state.currentPath = "";
    state.expanded.clear();
    state.directories.clear();
    state.paths = null;
    state.pathsStatus = "idle";
    state.pathsError = "";
    state.refsStatus = "idle";
    state.liveRepo.tree = [];
    state.liveStatus = "loading";
    state.liveError = "";
    render();
    try {
      const tree = empty ? [] : await state.liveClient.listTree(ref, "", { signal: controller.signal });
      if (controller.signal.aborted) return;
      state.liveRepo.tree = tree;
      state.directories.set("", { status: "ready" });
      state.liveStatus = "ready";
      const parts = path.split("/").filter(Boolean);
      if (file) parts.pop();
      let parent = "";
      for (const part of parts) {
        parent = parent ? `${parent}/${part}` : part;
        const entry = findEntry(parent);
        if (entry?.type !== "folder") { showToast("新版本中没有原目录，已返回仓库根目录。"); state.currentPath = ""; break; }
        state.expanded.add(parent);
        state.currentPath = parent;
        await loadDirectory(parent);
        if (controller.signal.aborted) return;
      }
      if (file && findEntry(path)?.type !== "file") {
        state.selectedPath = "";
        showToast("当前版本中找不到这个文件；文件树已显示可用路径。");
      }
      if (state.query.trim() || state.fileType !== "all") void loadSearchPaths();
      render();
    } catch (error) {
      if (controller.signal.aborted) return;
      state.liveStatus = "error";
      state.liveError = error.message;
      render();
    }
  }

  function findEntry(path, entries = currentRepo().tree) {
    for (const entry of entries) {
      if (entry.path === path) return entry;
      if (entry.type === "folder" && path.startsWith(`${entry.path}/`)) return findEntry(path, entry.children || []);
    }
  }

  async function loadDirectory(path) {
    const entry = findEntry(path);
    if (!entry || ["ready", "loading"].includes(state.directories.get(path)?.status)) return;
    const controller = liveController;
    state.directories.set(path, { status: "loading" });
    render();
    try {
      const children = await state.liveClient.listTree(state.refSha, path, { signal: controller.signal });
      if (controller.signal.aborted) return;
      entry.children = children;
      state.directories.set(path, { status: "ready" });
    } catch (error) {
      if (controller.signal.aborted) return;
      state.directories.set(path, { status: "error", error: `${error.message} 点击重试。` });
    }
    render();
  }

  async function loadRefs() {
    if (!state.liveRepo || state.refsStatus === "loading") return;
    const type = state.refPickerType;
    const page = state.refsNext[type];
    if (!page) return;
    const controller = liveController;
    state.refsStatus = "loading";
    state.refsError = "";
    renderRefOptions();
    try {
      const result = await state.liveClient.listRefs(type, { page, signal: controller.signal });
      if (controller.signal.aborted) return;
      state.liveRepo.refs.push(...result.items);
      state.refsNext[type] = result.nextPage;
      state.refsStatus = "ready";
    } catch (error) {
      if (controller.signal.aborted) return;
      state.refsStatus = "error";
      state.refsError = `${error.message} 点击重试。`;
    }
    renderRefOptions();
    if (type !== state.refPickerType) void loadRefs();
  }

  async function loadSearchPaths() {
    if (!state.liveRepo || state.liveStatus !== "ready" || (!state.query.trim() && state.fileType === "all") || state.pathsStatus !== "idle") return;
    const controller = liveController;
    state.pathsStatus = "loading";
    render();
    try {
      const paths = await state.liveClient.listPaths(state.refSha, { signal: controller.signal });
      if (controller.signal.aborted) return;
      state.paths = paths;
      state.pathsStatus = "ready";
    } catch (error) {
      if (controller.signal.aborted) return;
      state.pathsStatus = "error";
      state.pathsError = error.message;
    }
    render();
  }

  renderRepoOptions();
  render();

  if (globalThis.chrome?.runtime?.sendMessage) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === "ACTIVE_REPOSITORY_CONTEXT") applyPageContext(message.context, message.updatedAt);
    });
    backgroundRequest("GITLAB_INSTANCE_LIST")
      .then((response) => {
        gitlabInstances = response.instances;
        return backgroundRequest("GET_ACTIVE_REPOSITORY_CONTEXT");
      })
      .then((response) => applyPageContext(response.context, response.updatedAt))
      .catch(() => applyPageContext({ status: "unsupported", reason: "unavailable" }));
  }
})();
