# Phase 2 Plan: 桌宠本体化

## 1. 阶段目标

Phase 1 已经验证了核心闭环：

```text
本地事件 -> Tauri 后端 -> Svelte 控制器 -> Pixi 动画 -> feibi 可见
```

Phase 2 的目标是把当前“桌宠展示窗口”收敛成真正的“桌面宠物”：

```text
只看到角色本体，用户可以自然拖动它，调试信息默认隐藏。
```

这一阶段不追求更多 Agent 能力，也不扩展复杂交互。先把桌面存在感做对。

## 2. 当前状态判断

当前实现已经具备 Phase 2 所需的地基：

- Tauri 窗口已经是 frameless、transparent、always-on-top。
- 页面根节点和 body 已经使用透明背景。
- Pixi app 使用 `backgroundAlpha: 0`。
- `App.svelte` 外层已经有 `data-tauri-drag-region`。
- `PetController` 已能稳定加载 `/skins/feibi/pet.json`。

但当前视觉仍然偏调试/展示：

- `.pet-shell` 绘制了大面积径向背景。
- `.glow` 和 Pixi `platform` 形成舞台感。
- `status-card` 常驻显示 petName、status、animation。
- Tauri 主窗口高度 `470`，明显为状态卡和气泡预留了空间。
- 进度条和气泡是有用能力，但还没有“桌宠模式”和“调试模式”的边界。

## 3. 建议实施顺序

### Step 1: 定义显示模式

先在前端定义两个模式：

```text
pet mode   -> 默认模式，只显示桌宠本体
debug mode -> 开发模式，显示状态卡、调试文字、辅助背景
```

第一版可以用常量或环境变量控制，不必立刻做设置页。推荐先用一个简单开关集中控制：

```ts
const SHOW_DEBUG_OVERLAY = import.meta.env.DEV
```

如果希望开发时也能预览真实桌宠，可以进一步支持 query 参数或 Tauri 配置。

### Step 2: 去掉默认视觉外壳

默认模式中移除：

- `.pet-shell` 的径向背景。
- `status-card`。
- 用于展示舞台的 `glow`。
- 非必要的底部布局留白。

保留：

- `canvas`。
- 必要的气泡层，但气泡不应撑大默认视觉区域。
- 错误信息入口，但不要作为底部卡片常驻。

### Step 3: 收窄窗口尺寸

根据当前 canvas 尺寸，先把窗口从 `360x470` 收敛到更像桌宠的尺寸，例如：

```text
width: 320-360
height: 320-380
```

如果气泡仍显示在角色上方，需要为气泡保留少量上方空间；如果 Phase 2 要求“只保留宠物形象本身”，则默认模式可以隐藏气泡，把气泡延后到后续阶段重新设计。

推荐切法：

- 默认桌宠模式：窗口约 `340x340`，只显示宠物。
- debug 模式：允许更高窗口，显示气泡和状态卡。

### Step 4: 梳理拖动交互

目标体验：

```text
用户按住宠物可拖动整个窗口。
```

实现优先级：

1. 优先使用 Tauri 的 `data-tauri-drag-region`，让宠物区域成为拖动区域。
2. 确认 canvas 或 Pixi layer 不会吞掉拖动事件。
3. 如果 canvas 阻止 drag region 生效，再改用 Tauri window API 主动 `startDragging()`。

注意不要让底层透明区域形成过大的“隐形可拖动面板”。桌宠窗口可以是矩形，但交互上应尽量贴近角色本体。

### Step 5: 保留开发可观测性

不要彻底删除状态卡逻辑。Phase 2 只是默认不显示。

建议将以下信息放进 debug overlay：

- `petName`
- internal state
- current animation
- latest validation/render error
- optional progress value

这样后续调试事件协议和动画状态时不会失明。

### Step 6: 验证真实桌面体验

这一阶段必须手动验证：

- 启动后没有背景色块。
- 没有底部名字/状态文字。
- 桌宠可拖动。
- 关闭/隐藏/显示托盘功能仍工作。
- `coding/waiting/success/error` curl demo 仍能切换动作。
- macOS 透明窗口下没有明显白底、黑底或多余阴影。

## 4. 推荐任务拆分

### Task A: UI Shell 收敛

修改 `App.svelte` 和 `app.css`：

- 默认渲染只保留 canvas/pet。
- 状态卡进入 debug overlay。
- 背景和 glow 默认关闭。

验收方式：

- `npm run check`
- `npx tauri dev` 手动观察

### Task B: Window Profile 调整

修改 `src-tauri/tauri.conf.json`：

- 收窄默认窗口尺寸。
- 保持 `transparent: true`、`decorations: false`、`alwaysOnTop: true`、`shadow: false`。

验收方式：

- `npx tauri dev`
- 手动确认窗口不会裁切 feibi 动画。

### Task C: Drag Behavior 确认与补强

优先验证现有 `data-tauri-drag-region` 是否足够。

如果不足，再增加前端拖动处理：

- 在宠物容器上监听 pointer down。
- 调用 Tauri window drag API。
- 避免影响右键菜单或未来点击交互。

验收方式：

- 鼠标按住宠物主体可拖动窗口。
- 拖动时动画不崩、不选中文本、不出现浏览器默认拖拽。

### Task D: Debug Mode 最小化

把状态文字、错误信息、状态卡保留下来，但只在 debug 模式显示。

验收方式：

- 默认模式没有文字。
- debug 模式能看到必要状态信息。
- 初始化失败时仍能发现错误，不会完全静默。

## 5. 风险与注意点

- Tauri drag region 在 canvas 上的表现需要实测，不要只依赖类型检查。
- 窗口缩小后，Pixi scene 的位置、scale、平台阴影和进度条可能需要一起调整。
- 完全去掉气泡后，事件 message 会暂时不可见；这是可接受的，但需要在 spec 中明确。
- 透明窗口仍然是矩形窗口，点击区域可能比角色大；真正的像素级点击穿透可以留到后续阶段。
- macOS 与 Windows 的透明/阴影/拖动细节可能不同，本阶段优先保证 macOS 当前开发环境。

## 6. 不做事项

Phase 2 暂不做：

- Live2D、Rive、Lottie。
- 右键菜单。
- 设置页。
- 皮肤切换 UI。
- 多 Agent 状态队列。
- 物理移动、自动走路、边缘吸附。
- 像素级透明点击穿透。

这些都很诱人，但现在先让 feibi 成为一个干净、可拖、没有说明牌的桌宠。小步做稳，后面才有空间长出性格。
