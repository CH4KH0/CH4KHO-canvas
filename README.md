# CH4KHO-canvas 画布

面向 AI 图片创作的本地无限画布工作台。画布编排、AI 生图、参考图编辑、对话助手、提示词库、素材沉淀与在线素材浏览都在同一个界面里完成。

本项目是 [basketikun/infinite-canvas](https://github.com/basketikun/infinite-canvas) 的二次开发分支，在其基础上增加了本地化数据目录、侧栏入口定制与在线素材（Civitai）标签。上游原作者信息按 MIT 协议保留，前端页面标识一并保留。

## 与原作者的关系

- 原作者项目：[https://github.com/basketikun/infinite-canvas](https://github.com/basketikun/infinite-canvas)
- 原项目许可证：[MIT](LICENSE)
- 本分支地址：[https://github.com/CH4KH0/CH4KHO-canvas](https://github.com/CH4KH0/CH4KHO-canvas)

感谢原作者开源。二次开发仅做增量修改，不改动上游的署名与页面标识。

## 本分支新增能力

1. **侧栏入口**：左侧导航中的画布入口显示为「CH4KHO-canvas 画布」，Web 版与本地 CLI 版同步生效。
2. **在线素材标签**：画布左侧面板新增「在线素材」标签，接入 Civitai 公开接口。
   - 打开画布侧栏即可浏览当前热门作品，按底座模型（baseModel）自动分组。
   - 点击图片查看提示词：优先读取作品公开元信息；未公开时按作品使用的模型版本反查生成参数与提示词。
   - 「复刻到画布」把提示词作为文本节点插入画布，并把原图下载到本地资产目录。
   - 自动更新：每 1 小时刷新一次，也可点侧栏的刷新按钮手动更新；缓存失败时保留上一次成功的数据。
3. **数据本地化**：作品、渠道凭据、缓存与生成图片都保存在本机，不上传项目数据。生成图片使用资产目录，删除操作仅涉及本地资产，不触碰设备上的其他文件。
4. **画布编辑增强**：多选节点右键支持左/右/顶/底对齐、横向/纵向分布与统一尺寸，统一以最后选中的节点为基准；生图成功后画布实时收敛节点状态，无需重新进入画布即可看到图片。
5. **跟随项目地址更新**：提供同步脚本，从配置的远端拉取最新源码、安装依赖并重建，全部为拉取（只读远端），不上传本地数据。

自定义功能均带 `[CH4KHO]` 注释标记，并按 `PATCHES.md` 独立记录落点，官方版本更新后可按清单快速重放。

## 本地部署

需要 Node.js 22 或更高版本。

### 方式一：本地 CLI 版（推荐）

功能完整，作品与渠道凭据保存在本机目录，支持 MCP 让外部 AI 助手操作画布。

下载源码后在项目根目录执行：

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

启动后打开终端显示的地址（默认 `http://localhost:17371`）。作品默认保存在 `~/.infinite-canvas/workspace`，可用 `--data-dir` 指定其他目录。

也可直接使用原作者发布的包启动（不含本分支新增功能）：

```bash
npx -y @basketikun/infinite-canvas@latest serve --open
```

### 方式二：纯 Web 版

数据保存在浏览器本地，适合静态托管或二次开发：

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm dev:web
```

构建产物在 `apps/web/dist`。

## 跟随项目地址更新

```bash
node scripts/sync-upstream.mjs
```

默认拉取 `origin/main`，随后执行依赖安装和 Web 构建。可指定远端与分支：

```bash
node scripts/sync-upstream.mjs --remote=origin --branch=main
```

只拉代码不重建：

```bash
node scripts/sync-upstream.mjs --no-install
```

脚本只执行 `git fetch` + `git merge --ff-only` + 本地安装/构建，不会推送或上传任何本地数据。若本地有未在版本控制中的改动，先处理冲突再合并。

## 数据与安全说明

- 项目数据（画布、资产、缓存、配置）保存在本机，不随同步脚本上传；同步脚本仅从远端拉取源码。
- 在线素材通过统一的 network 适配层访问：本地版经本地服务代理转发，纯 Web 版由浏览器直连。API Key 等渠道凭据不会随素材请求发送。
- 生成图片与复刻图片存入本地资产目录。界面中的删除操作只移除本项目资产记录与对应本地文件，不影响设备上的其他数据。
- 源码已检查：未发现把 API Key 外发到第三方、硬编码密钥或隐蔽后门。调用脚本由用户自行管理，导入第三方脚本时请自行审阅其内容。
- 本地版无登录保护，仅在本机使用，不要绑定到公网地址或开放给他人访问。

## 在线素材数据来源

- Civitai 公开接口：`https://civitai.com/api/v1/images`、`https://civitai.com/api/v1/model-versions/{id}`
- 仅读取公开可访问的作品与元信息，按网站返回的底座模型字段自动分组。
- 素材版权归原作者所有，复刻仅用于本地创作参考。

## 目录结构

```
apps/web/            纯 Web 入口
apps/cli/            本地 CLI 版入口
packages/workbench/  共用工作台页面、组件与服务
plugins/             工作台插件
scripts/sync-upstream.mjs  跟随项目地址更新脚本
```

在线素材相关代码：
- `packages/workbench/src/services/api/online-assets.ts`：Civitai 拉取、解析、缓存与提示词反查
- `packages/workbench/src/components/canvas/side-panel/online-assets.tsx`：画布侧栏「在线素材」标签

画布增强相关代码：
- `packages/workbench/src/lib/canvas/ch4kho-align.tsx`：右键对齐、分布与统一尺寸
- `packages/workbench/src/lib/canvas/ch4kho-generation-refresh.ts`：生图结果实时收敛
- `PATCHES.md`：全部自定义功能的落点与官方更新后的重放清单

## 许可证

MIT。原作者 [basketikun/infinite-canvas](https://github.com/basketikun/infinite-canvas) 的署名与页面标识按原协议保留。
