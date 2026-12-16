# Folio

Folio 把项目笔记整理成可编辑的中文汇报。在 Anna 中生成大纲，调整标题、版式和顺序后，再逐页生成正文。可编辑文字和讲者备注、撤销、播放，并下载含原生图表的 16:9 PPTX。

## 体验

在 [Anna staging 开发者控制台](https://staging.anna.partners/developer?app=371&tab=versions) 的 Versions 页点击 **Install draft**，然后从 Anna 桌面打开开发者 `@niu-dev` 的 `deckcraft`。开发者工作稿供本账号测试。

- **免费体验**　点击「打开示例」，修改标题后点「应用编辑」。播放时可用方向键翻页、Esc 退出。导出后在 PowerPoint 中修改文字或进入柱状图的「编辑数据」。
- **真实生成**　点击「新建简报 → 填入试点素材」，确认 3 页，选择 Anna AI 和文本模型。点击「生成大纲」，审核后点「确认并生成正文」。每页单独请求，失败会暂停，已完成页可继续使用。「重试本页」发起一次新请求。
- **离线演练**　选择「本地演练 · 免费」。演练使用固定生成逻辑。在 Anna 中按项目自动同步至 APS，离线开发保存到本机。编辑区点「应用编辑」后写入项目。支持复制、增删页、Alt + ↑ / ↓ 调序、撤销重做、下载 JSON 快照。超过 32 KiB 时会提示下载快照。
- 模块二支持暖纸、深海两套主题和封面、要点、双栏、柱状图、结尾五种版式。图表提取支持「第1周自提订单12单」这类带标签、数量和单位的记录。其他格式的图表显示待核实。

## 本地开发

使用 Node 22+、npm 和 uv。在本目录执行以下命令。依赖锁包含项目使用的 Node 和 Anna CLI 版本。

```sh
npm ci
npm run dev
```

```sh
npm run check
npm run bench
```

可选的浏览器联调需另行启动，本次未运行。

```sh
npm run test:e2e
npx anna-app doctor
npx anna-app dev --no-llm
```

浏览器测试默认使用已安装的 Edge，可将 `FOLIO_BROWSER_CHANNEL` 设为 Playwright 支持且本机已安装的 Chromium 渠道。测试从本机启动 Vite，模拟 Anna 的握手、调用与流响应。只有在 staging 选择 Anna AI 并发起生成时才运行真实模型。

## 模块四候选版 0.4.0

应用名 Folio，slug 为 `deckcraft`，开发者 `@niu-dev`，Anna staging App ID 为 371。候选版安装与审核状态请以控制台为准。评审可先打开示例，编辑第 4 页柱状图后导出 PPTX，再从「新建简报」体验 Anna AI。

使用 Node 22.24.0 和 npm 在干净检出目录执行 `npm ci --no-audit --no-fund`、`npm run check`、`npm run bench`。默认流程不操作浏览器、不访问付费接口。前者检查类型、运行测试、构建、校验清单并扫描跟踪文件和构建包的常见凭据特征。后者用 jsdom 测量免费示例和模拟生成。结果在 reports/release.json 和 reports/bench.json。SHA-256 覆盖两个元数据文件（统一 LF）和按相对路径排序的 bundle 文件清单。跨系统比较时需核对具体文件。

会话用量可以下载为 JSON。仅保存本窗口计费回执、请求类别、模型、耗时和规模，不包含用户素材。inputSize 指笔记节选或指令字符数，截图为 data URL 字符数。确认余额为连接时快照，未回传金额的请求需按 Anna 账单核对。详情见 [候选验收清单](evidence/M4.md)。

仓库尚未指定开源许可。第三方依赖遵循各自许可证，未打包系统字体。优先测试 Windows Edge / Chrome 和桌面版 PowerPoint。

## 模块三开发稿

0.3.0 已同步至 staging r5。支持 #deckcraft 聊天接力、截图识别草稿、批量修改提案、莓果主题、大数字和图文页、只读快照。图片通过 APS 文件保存，工程索引仍受 32 KiB 限制。公开快照包含页面上展示的内容，建议仅用虚构材料测试。真实平台验收待完成，详见 [模块三验证清单](evidence/M3.md)。

## 模块二验收

[脚本结果和手动复核](evidence/M2.md) · [六页 PowerPoint 样稿](evidence/m2-six.pptx)

## 模块一验收

[逐项记录](evidence/M1.md) · [免费样例](evidence/staging-sample.pptx) · [三页真测产物](evidence/staging-real.pptx)

