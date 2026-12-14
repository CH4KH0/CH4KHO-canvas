# CH4KHO 自定义补丁清单

本项目基于原作者 [basketikun/infinite-canvas](https://github.com/basketikun/infinite-canvas) 的 v1.0.0（`d916904`）构建。
官方后续升级时，按本清单逐个重放自定义功能，避免被官方源码覆盖。所有自定义改动统一带 `[CH4KHO]` 注释标记。

## 基线

- 官方基线提交：`d916904 refactor: 升级重构到 1.0 版本`
- 同步脚本：`node scripts/sync-upstream.mjs`（只拉取远端公开源码，`--no-install` 可只看代码差异）
- 建议升级流程：先 `git diff d916904..HEAD -- <下列官方文件>` 导出改动 → 同步官方新版 → 对照本清单重放 → 保留本地 workspace / API Key / 生成图片不动。

## 自定义功能与落点

### 1. 左侧导航画布入口改名

- 官方文件：`apps/cli/ui/src/navigation.ts`、`apps/web/src/navigation.ts`
- 改动：画布入口显示为「CH4KHO-canvas 画布」。
- 提交：`c5a7b38`

### 2. 跟随项目地址更新脚本

- 新增文件：`scripts/sync-upstream.mjs`
- 无官方文件改动。
- 提交：`c5a7b38`

### 3. 在线素材标签（Civitai）

- 新增文件：
  - `packages/workbench/src/services/api/online-assets.ts`（Civitai API 客户端与本地缓存）
  - `packages/workbench/src/components/canvas/side-panel/online-assets.tsx`（侧栏面板）
- 官方文件改动：`packages/workbench/src/components/canvas/builtin-side-tabs.tsx`（注册标签）
- 提交：`6503abe`

### 4. 右键对齐 / 分布 / 统一尺寸

- 新增文件：`packages/workbench/src/lib/canvas/ch4kho-align.tsx`（全部逻辑，含 `[CH4KHO]` 标记）
- 官方文件改动：`packages/workbench/src/pages/canvas/project.tsx`（仅 2 行：import + 注册，均带 `[CH4KHO]` 标记）
- 重放：官方更新后只需在 `project.tsx` 的 `registerCanvasNodeMenus` 注册处补回那两行，其余逻辑在新文件内无需改动。
- 说明：多选节点右键，以最后选中的节点为基准，提供左/右/顶/底对齐、横向/纵向分布、统一尺寸。
- 注意：`contribute()` 的 id 必须以宿主插件前缀 `builtin:` 开头（见 `plugin-sdk/src/runtime/registry.ts` 的 `contribute` 校验），否则抛 `PLUGIN_INVALID` 导致整个画布挂载失败。本补丁用 `builtin:ch4kho-canvas-align-menus`；菜单项自身的 id 无前缀要求。
- 提交：`a4df7a3`；修复贡献点前缀的提交紧随本次修复。

### 5. 项目文档重写

- 官方文件：`README.md`、`CHANGELOG.md`、`apps/docs/` 下文档。
- 提交：`073ed8a` 及后续文档更新提交。

### 6. 生图结果实时收敛补丁

- 新增文件：`packages/workbench/src/lib/canvas/ch4kho-generation-refresh.ts`（带 `[CH4KHO]` 标记）。
- 官方文件改动：`packages/workbench/src/pages/canvas/project.tsx`（仅 2 行：import + 调用，均带 `[CH4KHO]` 标记）。
- 重放：官方更新后只需在 `project.tsx` 的画布 session 就绪处补回那两行；收敛逻辑在新文件内。官方若在 `CanvasSession` 接口改了事件名或 updateDocument 签名，按新 API 同步调整新文件即可。
- 说明：任务实际已完成但节点仍停在“生成中”时，基于最新文档把节点收敛为 success / error，避免必须重新进入画布才显示图片。触发走 `session.on("document.committed")`；官方写回路径在 `use-canvas-tasks.ts` 的 `publish()` → `updateDocument()`，会发出该事件。
- 收敛判据（本地模式关键）：只看「节点已有媒体结果（`hasNodeMedia`）+ 没有仍为 loading 的图片/文本槽位」。**不能**用「是否存在 `metadata.tasks` 绑定」判断任务是否在跑——本地模式任务完成后 binding 会残留（`finish()` 仅在未中止时清理，批量任务还会把外层状态重算回 loading），早期版本因此把已完成节点永久跳过，导致「API 已成功、画布仍显示生成中、切界面才出现」。收敛时一并清掉本节点残留绑定，避免下次挂载重复 restore。
- 提交：`a4df7a3`，残留绑定修复随本次提交。

### 7. Grok 生图 quality 参数白名单

- 官方文件：`packages/model-runtime/src/call-scripts/xai.ts`（`grok-image` 脚本的 `source`）。
- 改动：只在 `quality` 为 `low`/`medium`/`high` 时写入请求体；`auto` 或其他值一律省略，与 `openai.ts` 的白名单写法一致。
- 重放：官方更新后对照这一段替换 `if (options.quality) { data.quality = options.quality; }`，避免上游 400。
- 说明：`grok-imagine-image-quality` 模型不接受 `quality: "auto"`，画布里选「自动 · 4k」时会把 `auto` 原样发给上游触发 `status_code=400`。省略该字段由模型用默认质量即可。
- 提交：`5486947`。

### 8. Grok 生图返回格式兼容 b64_json，避开图片直链超时

- 官方文件：`packages/model-runtime/src/call-scripts/xai.ts`（`grok-image` 脚本的 `source`）。
- 改动：
  1. 请求体把 `response_format: "url"` 改为 `response_format: "b64_json"`，让网关直接回 base64，服务端不必再下载图片直链。
  2. 返回映射从 `return result.data.map(({url}) => ({url}))` 换成逐项解析，依次接受 `url` / `dataUrl` / `image_url` / `image.url` / `b64_json` / `data` / `base64`；base64 统一补成 `data:image/...;base64,` 前缀（PNG 魔数 `iVBOR` 判 png，其余 jpeg）。
- 重放：官方更新后对照本段替换请求体里的 `response_format` 与返回映射，两处缺一不可。
- 说明：真正病根是网关返回的图片 url 域名 `imgen.x.ai` 在本机直连超时——任务快照里 `upstream` 显示 status 200、url 确实存在，但服务端 `execute.ts` 的 `saveMedia` 在 `fetch(url)` 处卡住，落入 `MODEL_RESULT_MISSING`，画布才显示「未能读取生成结果」。实测同一网关加 `response_format: "b64_json"` 后直接返回 125992 字符的 JPEG base64，无需访问 `imgen.x.ai`。返回映射兼容保留，用于网关忽略 `response_format` 的兜底。该补丁不影响 `openai.ts` 的 gpt-image 流程。
- 提交：随本次修复提交。

### 9. Grok 参考图本地协议转 data URL

- 官方文件：`packages/model-runtime/src/call-scripts/xai.ts`（`grok-image` 脚本的 `source`）。
- 改动：`images` 数组里参考图地址从「仅 `blob:` 转 data URL」改为「凡不是 `http(s)://` 的一律 `utils.toDataUrl(source)`」，把本地 `asset://` 图片转成网关可识别的 data URL。
- 重放：官方更新后找到 `images: sources.map(...)` 的 `url:` 一行，按上述判断替换即可。视频脚本里的同款写法不在本问题范围，无需改。
- 说明：本地模式参考图地址是 `asset://<collection>/<key>`（由 `execute.ts` 的 `sourceUrl()` 生成），网关不认这个协议，返回 400 `image_url must either be a base64-encoded image or a URL.`。`utils.toDataUrl` 内部能解析 asset 协议并读出真实图片字节。实测 64x64 纯红 PNG 以 data URL 发送，网关返回 `created,data,usage`。
- 提交：随本次修复提交。

### 10. Gemini/NanoBanana 网关瞬态断连自动重试

- 官方文件：`packages/model-runtime/src/call-scripts/gemini.ts`（`gemini-image` 脚本的 `source`）。
- 改动：图片请求的 `utils.request` 外包一层最多 2 次的重试；仅当错误是 HTTP 5xx 或错误文本含 `GOAWAY`/`ECONNRESET`/`socket hang up` 时重试，间隔 800ms，非瞬态错误照旧抛出。
- 重放：官方更新后把图片 request 调用点替换为重试循环；`utils.sleep` 由 `script.ts` 提供。`video`、`text` 等其他脚本不动。
- 说明：NanoBanana 文生图正常，但带大图参考时请求体变大，中转网关偶发 HTTP/2 `GOAWAY` 断连（500，`bad_response_body`）。这是瞬态断连，不是参数错误，重试一次通常即可恢复；对照成功快照确认同样大小的参考图本身能正常生成。
- 提交：随本次修复提交。

### 11. 画布粘贴改用原生 paste 事件

- 官方文件：`packages/workbench/src/pages/canvas/clipboard.ts`、`packages/workbench/src/pages/canvas/project.tsx`。
- 改动：`pasteSystemClipboard` 增加可选 `payload`（`{ files?, text? }`），有 payload 时直接导入、不再调用 `navigator.clipboard.read()`；`project.tsx` 新增 `window` 的 `paste` 监听，从 `clipboardData.items`/`files` 取图片、`getData("text/plain")` 取文本，输入框与可编辑区域跳过；Ctrl+V 只在画布内存剪贴板有内容时拦截，外部内容交给原生事件，另留 250ms 兜底回退到 `clipboard.read()`。
- 重放：官方更新后把这两处按上述行为合并；`pasteSystemClipboard` 的 `payload` 分支和 `paste` 监听是新增代码，冲突时以粘贴事件优先、`clipboard.read()` 仅作回退。
- 说明：`navigator.clipboard.read()` 需要 `clipboard-read` 权限且要求文档处于焦点，权限被拒或焦点不在页面时抛 `NotAllowedError`，被 `executeCommand` 包成 `PLUGIN_OPERATION_FAILED`，界面只显示「插件操作未完成」。粘贴事件自带 `DataTransfer`，无需权限，图片可直接落盘入画布。顺带把插件操作失败的底层原因带进提示，便于定位权限、解码或存储问题。
- 提交：随本次修复提交。

### 12. gpt-image 输出格式（含 GIF）

- 官方文件改动：`packages/model-runtime/src/call-scripts/openai.ts`（`openai-image` 与 `openai-responses-image` 的 `output_format` 由常量 `"png"` 改为读取 `options.format`，仅 `gpt-image` 模型生效；b64 结果按所选格式拼 `data:image/<format>;base64,`）、`packages/model-runtime/src/script.ts`（`normalizePluginImages` 支持 `mimeType`）、`packages/shared/src/model-execution.ts`（`ImageModelRequest.options` 增加 `format`）、`packages/shared/src/canvas/schema/canvas.ts` 与 `packages/shared/src/canvas/tools/tools.ts`（节点 metadata 白名单加 `format`）。
- 工作台文件改动：`packages/workbench/src/lib/generation-options.ts`（新增 `imageFormat` 类别、`imageFormatOptions`、`supportsImageFormat`）、`packages/workbench/src/stores/use-config-store.ts`（`AiConfig.format`，默认 `png`）、`packages/workbench/src/services/api/image.ts`（请求透传 `format`）、`packages/workbench/src/components/image-settings-panel.tsx`（`gpt-image` 模型显示「输出格式」，非固定比例时可用）、`packages/workbench/src/components/canvas/canvas-node-prompt-panel.tsx`、`packages/workbench/src/lib/canvas/canvas-generation-helpers.ts`、`packages/workbench/src/lib/canvas/canvas-node-factory.ts`、`packages/workbench/src/pages/canvas/hooks/use-node-generation.ts`、`packages/workbench/src/components/canvas/nodes/image-transactions.ts`（节点 metadata 记录与回读 `format`）、`packages/workbench/src/components/canvas/nodes/image.tsx`（`mimeType === "image/gif"` 时用原图 blob 播放动图，其余仍用缩略图）。
- 重放：官方更新后，脚本内集中在 `output_format` 与 `return data.data || ...` 两处；工作台集中在 `ImageSettingsPanel` 质量区块下方新增的「输出格式」区块。非 `gpt-image` 模型脚本照旧发送 `png`，行为不变。
- 说明：缩略图仍是静态首帧（canvas → WebP），只有节点内预览改读原图，因此 GIF 会动但缩略图预览不动；下载走 `imageExtension(blob.type)`，GIF 直接得到 `.gif`。

## 数据安全边界

- 项目数据、API Key、生成图片只在本地：`workspace/`、浏览器 localforage、本地模型配置。
- 同步脚本只 `git fetch + merge`，不上传任何本地数据。
- 删除操作只作用于本地工作区内生成的图片，不涉及设备其他数据。
