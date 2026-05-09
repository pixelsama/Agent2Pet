# Feibi 接入排障记录

## 背景

项目接入 `feibi` 皮肤后，资源已经安装并复制到：

```text
apps/desktop/public/skins/feibi/
```

同时默认加载路径也已经切换到：

```text
/skins/feibi/pet.json
```

但第一次启动 `npx tauri dev` 时，桌宠没有显示出来。

## 现象

排查过程中实际遇到的是一组串联问题，而不是单一问题：

1. 应用白屏。
2. 页面挂载后，皮肤加载报 `Invalid base URL`。
3. 路径修复后，Pixi 动画精灵初始化继续报错，导致桌宠仍然不显示。

## 根因与修复

### 1. Svelte 5 入口仍在使用 Svelte 4 写法

#### 现象

浏览器控制台报错：

```text
component_api_invalid_new
Attempted to instantiate src/App.svelte with `new App`, which is no longer valid in Svelte 5.
```

#### 根因

项目已经使用 Svelte 5，但入口文件 [apps/desktop/src/main.ts](/Users/pixelsama/Dev/Github/desktop_pet/apps/desktop/src/main.ts:1) 仍然使用旧的：

```ts
new App({ target: ... })
```

#### 修复

改为 Svelte 5 的 `mount` API：

```ts
import { mount } from 'svelte'

const app = mount(App, {
  target: document.getElementById('app')!,
})
```

### 2. 皮肤贴图路径解析错误

#### 现象

页面不再白屏后，状态卡显示：

```text
Failed to construct 'URL': Invalid base URL
```

#### 根因

[apps/desktop/src/renderer/CodexPetRenderer.ts](/Users/pixelsama/Dev/Github/desktop_pet/apps/desktop/src/renderer/CodexPetRenderer.ts:1) 中用下面的方式拼接 atlas 路径：

```ts
new URL(manifest.spritesheetPath, manifestUrl)
```

这里的 `manifestUrl` 是类似 `"/skins/feibi/pet.json"` 的相对路径，不是完整 URL，所以在浏览器里会触发 `Invalid base URL`。

#### 修复

先把 manifest 路径解析成绝对 URL，再基于它拼接 `spritesheet.webp`：

```ts
const resolvedManifestUrl = new URL(manifestUrl, window.location.href)
const atlasUrl = new URL(manifest.spritesheetPath, resolvedManifestUrl).toString()
```

### 3. Pixi 动画精灵初始化方式不兼容当前版本

#### 现象

路径修复后，页面继续报错：

```text
Cannot read properties of undefined (reading 'texture')
```

#### 根因

[apps/desktop/src/renderer/PixiAtlasPlayer.ts](/Users/pixelsama/Dev/Github/desktop_pet/apps/desktop/src/renderer/PixiAtlasPlayer.ts:1) 中初始化 `AnimatedSprite` 时传入了空纹理数组。当前 Pixi 版本下，这种初始化方式会在内部访问纹理信息时报错。

#### 修复

用 `idle` 的第一组帧初始化 `AnimatedSprite`，再显式停在第 0 帧：

```ts
this.sprite = new AnimatedSprite(this.getFrames('idle'))
this.sprite.loop = true
this.sprite.gotoAndStop(0)
this.sprite.stop()
```

这样既兼容当前 Pixi 行为，也能保证初始状态可见。

## 最终涉及文件

- [apps/desktop/src/main.ts](/Users/pixelsama/Dev/Github/desktop_pet/apps/desktop/src/main.ts:1)
- [apps/desktop/src/renderer/CodexPetRenderer.ts](/Users/pixelsama/Dev/Github/desktop_pet/apps/desktop/src/renderer/CodexPetRenderer.ts:1)
- [apps/desktop/src/renderer/PixiAtlasPlayer.ts](/Users/pixelsama/Dev/Github/desktop_pet/apps/desktop/src/renderer/PixiAtlasPlayer.ts:1)
- [apps/desktop/src/app/pet-controller.ts](/Users/pixelsama/Dev/Github/desktop_pet/apps/desktop/src/app/pet-controller.ts:47)
- [apps/desktop/public/skins/feibi/pet.json](/Users/pixelsama/Dev/Github/desktop_pet/apps/desktop/public/skins/feibi/pet.json:1)

## 验证方式

修复后执行：

```bash
cd /Users/pixelsama/Dev/Github/desktop_pet/apps/desktop
npm run check
npm test
npx tauri dev
```

预期结果：

- `npm run check` 通过
- `npm test` 通过
- 应用窗口能正常显示 `feibi`
- 状态卡从报错恢复为正常显示 `feibi`

## 经验总结

这次问题说明，桌宠皮肤“接入成功”至少要同时满足三件事：

1. 前端框架入口能正常挂载。
2. `pet.json` 与贴图 URL 能被正确解析。
3. 渲染器初始化方式必须和当前 Pixi 版本兼容。

以后如果再次出现“资源明明在，但桌宠不显示”，建议按这个顺序排查：

1. 先看页面是否白屏。
2. 再看状态卡错误信息。
3. 再看浏览器控制台或 Tauri dev 日志。
4. 最后检查 atlas 尺寸、路径和 Pixi 初始化逻辑。
