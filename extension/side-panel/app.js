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
    return repositories[state.repoId];
  }

  function collectFiles(entries = currentRepo().tree, output = []) {
    for (const entry of entries) {
      if (entry.type === "folder") collectFiles(entry.children, output);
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
        for (const child of sortedEntries(entry.children)) group.append(renderTreeNode(child, depth + 1));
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
    $("#tree-count").textContent = state.query ? "" : `${collectFiles().length} 个文件`;
  }

  function renderTree() {
    renderBreadcrumbs();
    const treeList = $("#tree-list");
    const empty = $("#tree-empty");
    const query = state.query.trim().toLocaleLowerCase();
    if (query) {
      const results = collectFiles().filter((entry) => {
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
    path.textContent = entry.path;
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

  function render() {
    const repo = currentRepo();
    const sidebarLeft = state.position === "left";
    $(".workspace").classList.toggle("sidebar-left", sidebarLeft);
    document.body.classList.toggle("sidebar-left", sidebarLeft);
    document.documentElement.dataset.theme = state.theme === "system" ? (systemTheme.matches ? "dark" : "light") : state.theme;
    document.documentElement.dataset.provider = repo.provider === "GitLab" ? "gitlab" : "github";
    $("#position-select").value = state.position;
    $("#theme-select").value = state.theme;
    renderHostPage();
    $("#provider-mark").textContent = repo.provider === "GitLab" ? "GL" : "GH";
    $("#provider-mark").classList.toggle("gitlab", repo.provider === "GitLab");
    $("#repo-host").textContent = `${repo.provider} · ${repo.host}`;
    $("#repo-label").textContent = `${repo.owner} / ${repo.name}`;
    $("#ref-name").textContent = state.ref;
    $("#ref-kind").textContent = state.refKind === "tag" ? "标签" : "分支";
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

  function openFile(path) {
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
    if (refs.length === 0) list.append(createEmptyOption("没有匹配的版本"));
  }

  function createEmptyOption(message) {
    const empty = document.createElement("div");
    empty.className = "popover-empty";
    empty.textContent = message;
    return empty;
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
    const repo = currentRepo();
    const encodedRef = encodeURIComponent(state.ref);
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    return repo.provider === "GitLab"
      ? `${repo.webUrl}/-/blob/${encodedRef}/${encodedPath}`
      : `${repo.webUrl}/blob/${encodedRef}/${encodedPath}`;
  }

  function buildRawFileUrl(path) {
    const repo = currentRepo();
    const encodedRef = encodeURIComponent(state.ref);
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    return repo.provider === "GitLab"
      ? `${repo.webUrl}/-/raw/${encodedRef}/${encodedPath}`
      : `https://raw.githubusercontent.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/${encodedRef}/${encodedPath}`;
  }

  async function downloadFile(path) {
    try {
      const response = await fetch(buildRawFileUrl(path));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = path.split("/").at(-1);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`已开始下载 ${link.download}`);
    } catch {
      showToast("下载失败：平台未能提供此文件，请重试或打开 Raw 文件。");
    }
  }

  function chooseRef(name, kind) {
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
    const option = event.target.closest("[data-ref-name]");
    if (option) chooseRef(option.dataset.refName, option.dataset.refKind);
  });
  document.querySelectorAll("[data-ref-type]").forEach((tab) => tab.addEventListener("click", () => {
    state.refPickerType = tab.dataset.refType;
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
    render();
  });
  $("#scope-select").addEventListener("change", (event) => { state.scope = event.target.value; render(); });
  $("#type-select").addEventListener("change", (event) => { state.fileType = event.target.value; render(); });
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
    if (state.selectedPath) copyText(buildFileUrl(state.selectedPath), "示例链接");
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

  renderRepoOptions();
  render();
})();
