# CodeSeam 设计指引

本文件是 CodeSeam 客户端的**唯一 UI 设计与样式工程规范**（定义必须遵守的规则）。历史视觉对照、截图证据与逐页质检记录见 [design-qa.md](design-qa.md)。

---

## 1. 颜色与主题规范

所有颜色必须集中声明于 [src/styles/tokens.css](src/styles/tokens.css)，禁止在其它 `.css` 文件中直接书写 `#hex`、`rgb()`、`rgba()`（由 `npm run boundaries` 强制拦截）。

### 1.1 前景色（Ink）与实心填充色（Fill）严格解耦

明暗主题切换时，前景色与实心填充色的明度变化方向相反，严禁混用：

| 类别 | Token | 适用场景 | 禁止场景 |
| --- | --- | --- | --- |
| 品牌前景色 | `--brand`、`--brand-strong` | 文字、图标、Tab 激活态、outline 边框、焦点环、`accent-color` | 不得作为搭配 `--on-primary` 白色文字/图标的实心按钮背景 |
| 品牌填充色 | `--brand-fill`、`--brand-fill-hover`、`--primary-fill` | 实心主按钮、开关激活轨道、步骤激活圆点（配合 `--on-primary`） | 不得用于普通正文文字 |
| 语义前景色 | `--success`、`--warning`、`--danger` | 状态文案、状态图标、错误提示、危险边框 | `--danger` 不得作为白字实心背景 |
| 语义填充色 | `--success-fill`、`--danger-fill` | 完成徽章、窗口关闭按钮悬浮底、失败状态圆徽（配合 `--on-primary`） | — |

### 1.2 三套主题模式完整覆盖

1. **对比度底线**：所有文字及带文字/图标的实心填充按钮，在浅色与深色模式下均须达到 WCAG AA 标准（正文及按钮文字 ≥ 4.5:1，大标题及非文本控件边框 ≥ 3:1）。
2. **深色模式必覆写**：凡涉及文本、表面、边框、悬浮态、遮罩、渐变填充、阴影的颜色 Token，在 `:root` 新增时必须同步在 `@media (prefers-color-scheme: dark)` 中给出适配值（`npm run boundaries` 自动校验）。
3. **高对比度与降透明**：保留并维护 `@media (forced-colors: active)`（使用系统语义色 `Canvas`、`CanvasText`、`ButtonFace`、`ButtonText`、`Highlight`、`HighlightText`、`GrayText`）及 `@media (prefers-reduced-transparency: reduce)`（将半透明表面回退为 `--surface-solid` 并关闭 `--blur`）。

---

## 2. 排版、间距、圆角与层级

### 2.1 字号与字重

- **字号**：必须优先使用语义 Token（`--font-xs`、`--font-sm`、`--font-base`、`--font-lg`、`--font-xl`、`--font-heading`、`--font-subtitle`、`--font-title`），禁止在业务样式中新增零碎字号（如 `1.17rem`、`1.23rem`、`1.58rem`）。
- **字重三档**：统一使用 `400`（正文与说明）、`600`（标签、按钮、行标题）、`700`（页面主标题与关键统计数值）；不再新增 `font-weight: 650`（Windows `Microsoft YaHei UI` 非可变字体下无法稳定区分）。
- **等宽数字**：延迟、版本号、时间、计数、端口与 IP 列必须设置 `font-variant-numeric: tabular-nums`。
- **单位一致性**：业务页面与公共组件优先使用 `rem`；仅 1px 细边框、窗口控制按钮尺寸等物理像素锚点使用 `px` 并集中定义于 `tokens.css`。

### 2.2 间距、圆角与 `z-index`

- **间距**：优先复用 `--space-1` 至 `--space-6`（`0.25rem` 递增至 `1.75rem`）。
- **圆角**：仅使用以下阶梯及 `50%`，禁止新增 `999px` 或随意圆角数值：
  - `--radius-xs` (`4px`)：小标签、参数来源徽章、国旗缩略图
  - `--radius-sm` (`10px`)：按钮、输入框、下拉菜单、小图标底块
  - `--radius-md` (`12px`)：导航高亮块、Toast、轻提示容器
  - `--radius-lg` (`16px`)：主卡片、弹窗
  - `--radius-pill` (`30px`)：胶囊徽章、开关轨道、进度条
- **层级（`z-index`）**：必须使用 `tokens.css` 中的层级 Token，禁止硬编码任意大数值：
  - `--z-sticky` (`10`)：吸顶表头
  - `--z-dropdown` (`100`)：下拉菜单与浮层操作
  - `--z-toast` (`1000`)：全局通知容器
  - `--z-window-frame` (`9999`)：无边框桌面窗口外描边

---

## 3. 响应式布局与媒体查询规范

1. **禁止重复与倒序断点**：同一 CSS 文件内不得重复声明相同的 `@media (...)` 块；宽度断点必须严格按**从宽到窄降序**书写（防止宽断点覆盖窄断点），由 `npm run boundaries` 自动校验。
2. **推荐标准断点**：
   - 窗口宽度：优先使用 `width <= 1250px`（中屏收敛）与 `width <= 950px`（紧凑窗口，覆盖最小窗口宽度 820px）；如无必要不再新增零碎宽度断点。
   - 窗口高度：统一使用 `height <= 800px`（矮窗口压缩垂直留白）。
   - 局部卡片自适应：优先采用 `@container` 容器查询（参考 `RuntimeSummary.module.css` 与 `ProxyFields.module.css`），减少对全局窗口宽度的耦合。
3. **最小窗口底线**：日常工作区在 `820 × 560` 下必须保持 `scrollWidth <= clientWidth`（无页面级横向滚动条）；表格、Tab 栏等宽内容允许容器内局部横向滚动，主内容区纵向可滚动，页脚底栏始终可见。

---

## 4. 组件归属与复用边界

| 目录 | 负责的内容 | 依赖与使用规范 |
| --- | --- | --- |
| `src/components/ui` | Button、Badge、TextInput、Select、Textarea、Checkbox、Radio、Switch、Surface、Dialog、ConfirmDialog、DetailDialog、TabList、DropdownMenu、ToastProvider | 纯 UI 原语，严禁依赖 `services` / `features` / `app`。声明原生字段属性、禁用状态与可访问名称；Dialog 管理模态与焦点恢复，TabList 与 DropdownMenu 分别管理 Tab 与弹出菜单的键盘导航及焦点恢复。 |
| `src/components/layout` | WindowShell、WorkspaceShell、WindowActions、WizardHeader、WizardActions、BackButton、WorkspaceHeader、WorkspacePanel、PanelTitle、WorkspaceStatusBar、SettingGroup、SettingRow | 外壳负责窗口与导航，页头负责标题，面板负责内容编排；向导操作区通过 `WizardActions` 接入固定页脚。不向通用外壳新增业务页私有特化类。 |
| `src/components/business` | StatusLabel、DetectionSummary、CheckRow、RuntimeIdentity | 跨页复用的业务展示件；调用方传入检测状态、文案、运行环境和出口数据，状态判定与数据读取归功能模块。 |
| `src/features` 与 `src/app` | NodeEditor、NodeEditorDialog、ProxyFields 及各页专用内容、跨页流程与弹窗 | 节点功能复用编辑器和字段，应用层负责启动修复、切换环境与跨页流程。优先复用公共原语，避免双类名提权（`.foo.foo`）和 `stylelint-disable no-descending-specificity`；新增全局可复用的浮层或菜单应沉淀回 `components/ui`。 |

### 核心原语使用规范

- **`Button`（视觉与尺寸正交）**：
  - `variant`：`primary`（主操作）、`secondary`（默认次操作）、`outline`（品牌描边操作）、`ghost`（无边框图标或轻操作，如弹窗关闭）、`danger`（破坏性描边操作）。
  - `size`：`sm`（`--control-height-sm`，弹窗页脚/紧凑工具栏）、`md`（默认，`--control-height-md`，行内操作与表单对齐）、`lg`（向导底部主/返回操作）、`icon`（`--control-height-md` 方形图标按钮）、`icon-sm`（`--control-height-sm` 紧凑图标按钮）。
  - 业务页禁止覆写 `Button` 的背景、边框、字号与内边距；仅允许在必要时控制布局属性（如 `min-width` 或 `margin-left: auto`）。
- **表单输入控件（`TextInput` / `Select` / `Textarea`）**：
  - 统一复用 `--control-height-sm` / `--control-height-md`、`--control-bg`、`--control-border`，支持 `size="sm" | "md"`，禁止在业务页手写裸 `<textarea>` 或未封装的 `<input type="date">` 样式。
- **弹出菜单（`DropdownMenu`）**：
  - 所有操作下拉菜单必须使用 `DropdownMenu`，统一提供 `role="menu"` / `role="menuitem"`、`ArrowUp/Down/Home/End`、`Esc` 焦点恢复、外部点击关闭、分隔线与 `tone="danger"` 危险项样式，禁止在业务页另写局部菜单组件。
- **状态徽章与来源标签（`Badge`）**：
  - 统一通过 `tone="neutral | brand | success | warning | danger"`、`size="sm | md"` 与 `pill` 区分胶囊状态徽章和方角来源标签；未接通功能优先使用 `Badge`（如「即将支持」）替代无解释的灰显禁用按钮。

### 图标与位图资源

- 界面功能图标统一使用 `lucide-react`，禁止手绘等价路径或用 CSS 几何图形替代图标。
- 位图图标（PNG）入库前必须裁剪多余透明留白并居中于统一正方形画布（保留 4px 抗锯齿安全边距），禁止在 CSS 中使用 `transform: scale(...)` 补偿图片留白。

---

## 5. 交互、无障碍与桌面端体验

1. **焦点与键盘**：焦点环由 [src/styles/base.css](src/styles/base.css) 统一提供（`:focus-visible`），禁止裸写 `outline: none` 取消键盘可见焦点；Tab 栏与弹出菜单须支持方向键与 `Esc` 关闭并恢复触发器焦点。
2. **动效与降级**：[src/styles/base.css](src/styles/base.css) 统一提供全局旋转动画 `@keyframes codeseam-spin` 与 `@media (prefers-reduced-motion: reduce)` 降级（自动将 `codeseam-spin` 置为静止）；禁止在业务样式中重复声明 `@keyframes spin / rotate`，新增过渡保持轻快（约 120ms），不阻断用户连续操作。
3. **滚动条**：全局继承 `base.css` 的细滚动条样式（`scrollbar-width: thin; scrollbar-color: var(--line-strong) transparent`），保持与浅色/深色界面的视觉一致。
4. **弹窗一致性**：
   - 确认类或破坏性操作统一使用 `ConfirmDialog`：右对齐操作按钮，默认聚焦「取消」按钮，执行中通过 `pending` / `locked` 锁定关闭。
   - 只读详情统一使用 `DetailDialog`：标题栏关闭按钮具备统一热区、hover 态与 `aria-label`。
5. **未接通与禁用态**：未实现或受条件限制的功能按钮禁用时，必须在界面文案或提示中明确原因，不出现无解释的灰显控件。

---

## 6. 自动化门禁与质检要求

每次 UI 改动必须通过以下命令：

```powershell
npm run check
npm test
```

其中 `npm run boundaries`（[scripts/check-boundaries.mjs](scripts/check-boundaries.mjs)）自动守卫：
- 禁止在 `src/styles/` 之外硬编码颜色值；
- 禁止将前景色 Token（`--brand-strong`、`--danger`）误用为 `background` / `background-color`；
- 校验 `src/styles/tokens.css` 深色模式完整覆盖所有主题敏感颜色/表面/填充 Token；
- 禁止同一 CSS 文件内出现重复的 `@media` 块或倒序的宽度断点（`width <= Npx` 必须从大到小排列）；
- 禁止在 `src/styles/` 之外重复声明旋转 `@keyframes`（统一复用 `codeseam-spin`）；
- 维持 `components` / `services` / `features` / `bindings` 前后端依赖分层。

涉及主要页面或公共原语的视觉改动，须在浅色、深色、高对比度模式以及 `820 × 560` 最小窗口下复核，并将质检结论与截图证据追加至 [design-qa.md](design-qa.md)。
