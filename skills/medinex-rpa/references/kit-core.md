# MedinexRPA kit core 公共参考（Web / Mobile 共用）

这里记录 Web 与 Mobile 共用的 core 能力。两边使用的是同一份源码（`src/engine/kit/core/`），通过 `npm run sync:kit-core` 同步，不在两个仓库各写一份。

- Web 页面专属能力：[kit-reference.md](kit-reference.md)、[kit-web.md](kit-web.md)
- Mobile 设备专属能力：[script-guide.md](script-guide.md)

## 命名空间（推荐）与旧平铺 API

新脚本建议使用命名空间；旧平铺写法长期保留，行为一致。

| 命名空间 | 旧平铺 API | 说明 |
|---|---|---|
| `kit.text.*` | `kit.errText` / `kit.normalizeText` 等 | 文本与错误工具 |
| `kit.date.*` | 无（新增即命名空间） | 日期解析/比较/格式化 |
| `kit.excel.*` | Mobile：`kit.readExcel` / `kit.readExcelRows` / `kit.writeExcelCell` | Excel 会话与整表读写 |
| `kit.state.*` | Web：`kit.openState` / `kit.createJsonl` | JSON 状态与 JSONL |
| `kit.csv.log` | Web：`kit.csvLog` | CSV 明细 |
| `kit.ledger.create` | Web：`kit.createLedger` | 结果核实台账 |
| `kit.ai.chat` | Web/Mobile：`kit.aiChat` | OpenAI 兼容对话 |
| `kit.notify` | 同名 | 企微群机器人通知 |
| `kit.html.*` | 无 | Node 侧 HTML 解析与 `__NEXT_DATA__` 提取（node-html-parser） |
| `kit.lock.*` | 无 | 跨进程文件锁（proper-lockfile） |
| Web `kit.watch.texts` | `kit.watchTexts` | 短暂文案监听（仅 Web） |
| Web `kit.menu.select` | `kit.selectFromMenu` | 自定义下拉选择（仅 Web） |

## 2.5 文本 / 错误工具

```js
kit.errText(err, 160)                 // 取错误首行并截断，超出加 …
kit.escapeRegExp(text)               // 安全拼进 new RegExp()
kit.normalizeText(text, { compact })  // 默认折叠空白并 trim；compact:true 去掉所有空白
kit.clampText(text, max, suffix = '') // 按字符截断（不切坏 emoji），可选后缀
kit.parseCnNumber('1.2万')            // → 12000，支持 千/万/亿/w/k
```

## 等待与并发

### `kit.waitStable(reader, options?)`

反复调用 `reader()`，连续得到相同 JSON 表示后返回最后一次值。

| 参数 | 默认值 | 说明 |
|---|---:|---|
| `timeoutMs` | `waitTimeout` | 总等待上限；不保证能中断一个自身永不返回的 reader |
| `intervalMs` | 200 | 两次读取间隔 |
| `stableTimes` | 2 | 连续相同次数，最小 1 |
| `label` | `'页面状态'` | 超时错误名称 |

reader 应选择业务关键字段；如果返回值包含时间戳等持续变化字段，可能永远不稳定。

### `kit.waitUntil(reader, predicate?, options?)`

反复异步调用 `reader()`，直到 `predicate(返回值)` 为真并返回该值；超时抛 `KIT_TIMEOUT`（附 `lastValue`、`lastError`）。

| 参数 | 默认值 | 说明 |
|---|---:|---|
| `predicate` | `Boolean` | 判断读取结果是否就绪 |
| `timeoutMs` | `waitTimeout` | 超时上限 |
| `intervalMs` | 300 | 轮询间隔 |
| `label` | `'条件'` | 超时错误文案 |
| `ignoreError` | false | reader 抛非取消异常时是否忽略并继续轮询 |

每次读取前后都会响应取消（`checkpoint`/`signal`）。适合详情加载、上传进度、按钮可用等场景：

```js
const data = await kit.waitUntil(
  () => readDetail(),
  (d) => d.title && d.time,
  { timeoutMs: 10000, intervalMs: 500, label: '详情加载' }
);
```

### `kit.pool(items, worker, options?)`

同一 Node 进程内按固定并发数调度异步任务（不创建线程或标签页），用于批量抓取、批量校验等 I/O 并发场景。

| 参数 | 默认值 | 说明 |
|---|---:|---|
| `concurrency` | 5 | 同时在途的任务数 |
| `attempts` | 1 | 单项总尝试次数（在 lane 内部重试，不增加并发） |
| `retryDelayMs` | 0 | 重试间隔 |
| `delayMs` | 0 | 每条完成后的等待；数字为固定值，`[min,max]` 为随机范围 |
| `continueOnError` | true | 单项失败是否继续；false 时停止其它 lane 并抛错 |
| `onItemDone(entry)` | - | 每条完成（成功或失败）后串行调用，适合回写文件/Excel |
| `onProgress(info)` | - | 每条完成后的进度回调 |

返回 `{ results, failures, done, failed, total }`；`results` 按原数组下标存放，`failures` 为 `{ index, item, error }`。用户停止（`checkpoint`/`signal`）抛 `err.cancelled`，不计入失败。

```js
const report = await kit.pool(links, async (url, index, lane) => {
  const res = await kit.pageFetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseHtml(res.data);
}, {
  concurrency: 5,
  attempts: 2,
  retryDelayMs: 1500,
  delayMs: [300, 800],
  onItemDone: async ({ item, value, error }) => {
    await excel.writeRow(item.row, error ? { C: '失败' } : { C: '完成', D: value });
  },
});
```

## Excel

### `kit.excel.open({path, loadDep, sheetIndex = 0, headers?, widths?})`

`headers` 可为 `{D: '昵称', E: '点赞'}` 自动补齐缺失表头，`widths` 可为 `{D: 20}` 设置列宽；未传则保持原样。

返回：

- `rows()`：`[{n, values}]`，n 是 Excel 实际行号。
- `cellText(rowNum, col)`：读取文本，兼容富文本、公式结果等常见单元格值。
- `cellLink(rowNum, col)`：读取超链接对象，没有时返回文本。
- `rowFilled(rowNum, cols)`：指定列是否都已有值（用于断点续跑判断）。
- `writeCell(rowNum, col, value, {retries = 3})`：写单个单元格并立即存盘。
- `writeRow(rowNum, values, {save = true, retries = 3})`：一次写一行多列（数组或 `{列: 值}`），只存盘一次。
- `writeCells(updates, {save = true, retries = 3})`：批量写多个单元格，`[{row, col, value}]` 或 `[[row, col, value]]`。
- `writeRows(rows, {batchSize = 1, retries = 3})`：批量写多行，每 `batchSize` 行存盘一次，最后再存一次。
- `ensureHeaders(headers)` / `setWidths(widths)` / `save()`：单独补表头、设列宽、保存。

列号支持数字（`4`）或字母（`'D'`）。同一 handle 的所有写入会串行排队并自动重试 3 次，适合在 `pool` worker 或 `onItemDone` 里调用；最终失败抛错。

Excel/WPS 占用可能导致写入失败。写入期间不要由其他进程同时修改同一工作簿。

### 整表快捷方法（`kit.excel` 命名空间）

- `kit.excel.read(file, { column = 1 })`：读第一张表某一列，返回非空字符串数组。
- `kit.excel.readRows(file)`：读第一张表，按表头返回 `{ headers, rows }`（第一行表头；每行含 `__row` 与 `列N`）。
- `kit.excel.writeCell(file, { row, column = 3, value })`：打开文件写一个单元格并保存，失败自动重试 3 次。
- 批量写入同一个文件请用 `kit.excel.open(...)` 会话，不要反复调用整表写。

Mobile 旧平铺方法 `kit.readExcel` / `kit.readExcelRows` / `kit.writeExcelCell` 保留，内部委托给以上方法。

### `kit.date`（基于 dayjs）

| 方法 | 说明 |
|---|---|
| `date.parse(text, { reference })` | 解析中文/绝对/相对日期（`2026年12月3日`、`2026-12-03 08:05`、`12-01`、`刚刚`、`昨天`、`N分钟/小时/天/周前`），失败返回 `null` |
| `date.format(value, pattern)` | dayjs 格式化，失败返回空字符串；默认 `YYYY-MM-DD HH:mm` |
| `date.formatDuration(seconds)` | 秒数转 `mm:ss` 或 `h:mm:ss` |
| `date.isSameOrAfter(publishText, deadlineText, { reference })` | 按天比较发布时间是否不早于截止日；截止日为空视为通过，相对时间视为通过 |
| `date.diffDays(a, b)` | 两个日期按天差（`b - a`），无法解析返回 `null` |

解析相对时间时参考当前时间，也可传 `reference` 固定基准。

## 状态与 JSONL

## 7. 状态与 JSONL

### `kit.openState({file, defaults = {}})`

异步打开或创建 JSON 状态文件（需要 `await`）。只存 JSON 可序列化数据；Date、Map、undefined、函数等不要直接作为状态值。

返回对象：

| 成员 | 行为 |
|---|---|
| `data` | 当前内存状态 |
| `get(key, fallback)` | 读取字段 |
| `set(key, value)` | 修改并原子落盘，返回 value |
| `update(mutator)` | 修改并落盘；mutator 可原地修改，也可返回新状态对象 |
| `save()` | 将直接修改过的 data 落盘 |
| `reload()` | 从文件重新读取并替换内存状态 |
| `flush()` | 等待当前写入队列结束 |

`set/update/save/reload` 串行执行。写文件采用同目录临时文件 + rename，避免半截 JSON。直接修改 `state.data` 后必须调用 `save()`。

### `kit.createJsonl(file, {append = true})`

- 默认追加；`append:false` 会先清空文件。
- `append(record)`：一行一个 JSON，多个并发调用按调用顺序写入。
- `read()`：等待写入完成后读取全部记录；某行损坏会报对应行号。
- `flush()`：等待当前写入队列。

JSONL 适合事件和明细，不适合需要随机修改的大状态。

## 结果核实台账

## 5. 结果核实台账

### `kit.createLedger({onCredit})`

适用于“操作已发出，但结果暂时不确定”的场景。

- `mark(item)`：按 `item.key` 去重后加入待核实队列。
- `reconcile(isPresent)`：逐项调用 `isPresent(item)`；返回 false 表示已不在原位置/已生效，调用 `onCredit(item)` 补记。返回本次补记数。
- `resolve(key)`：确认完成后移除。
- `size`：当前待核实数。

**边界**：台账仅在内存中，进程崩溃会丢失。需要崩溃恢复时，应配合 `openState` 或 `createJsonl` 持久化。`isPresent` 的业务含义完全由调用方定义。

## AI 对话

### `kit.aiChat(options)`

OpenAI 兼容的 Chat Completions 封装，返回助手回复文本（`raw:true` 返回原始 JSON）。

| 参数 | 默认值 | 说明 |
|---|---|---|
| `baseUrl` | 必填 | 接口基地址或完整 `/chat/completions` 地址 |
| `apiKey` / `model` | 必填 | 鉴权 Key 与模型名 |
| `system` / `prompt` | `''` | 组装 system + user 消息；也可直接传 `messages` |
| `temperature` / `maxTokens` | - | 可选生成参数 |
| `timeoutMs` | 30000 | 请求超时 |
| `headers` / `extraBody` | `{}` | 追加请求头 / 请求体字段 |
| `attempts` | 1 | 失败重试次数（仅 Web kit） |

```js
const reply = await kit.aiChat({
  baseUrl: 'https://api.example.com/v1', apiKey, model: 'demo-model',
  system: '你是一个专业的视频评论助手', prompt,
});
```

## Node 侧 HTML 解析（`kit.html`）

用于 `pageFetch` / `request` 拿到静态 HTML 后在 Node 侧提取，不必切回浏览器 `evaluate`。底层 `node-html-parser` 首次使用时懒加载。

| 方法 | 说明 |
|---|---|
| `html.parse(html, options?)` | 返回 node-html-parser 根节点，可用 `querySelector` / `querySelectorAll` / `textContent` 等 |
| `html.text(html, selector?)` | 提取整页或指定选择器的纯文本（空白折叠） |
| `html.query(html, selector, { limit? })` | 返回 `[{ tag, text, attrs, html }]`；`limit > 0` 截断数量 |
| `html.nextData(html, selector = '#__NEXT_DATA__')` | 提取 script 内 JSON 并解析；找不到/为空/JSON 损坏抛错 |

```js
const res = await kit.pageFetch(url);
const items = await kit.html.query(res.data, '.card');
const data = await kit.html.nextData(res.data); // pageProps...
```

## 跨进程文件锁（`kit.lock`）

多实例/多进程共享同一个 Excel 或状态文件时，用文件锁包住“读 → 改 → 写”。底层 `proper-lockfile` 懒加载；单实例内部写入仍沿用 excel/state 自带串行队列。

| 方法 | 说明 |
|---|---|
| `lock.withLock(file, fn, options?)` | 自动获取并释放锁，`fn(handle)` 的返回值原样返回；异常也会释放 |
| `lock.acquire(file, options?)` | 返回 `{ file, release }`，必须 `try/finally release()` |
| `lock.isLocked(file)` | 排查用非原子检查，返回当前是否被锁 |

选项：`retries`（默认 10，或传 proper-lockfile 的 retry 对象）、`factor`、`minTimeout`、`maxTimeout`、`stale`（默认 30000）、`realpath`（默认 false）、`createFile`（默认 true，目标不存在时自动建空文件）、`onCompromised`。

```js
await kit.lock.withLock(excelPath, async () => {
  const rows = await kit.excel.readRows(excelPath);
  // 读改写后写回…
}, { retries: 20, stale: 30000 });
```

不要在锁内调用 `withLock` 同一文件（会自锁等待）；锁只保护遵守同一约定的进程，外部 Excel/WPS 不会自动遵守。

## CSV 与通知

### `kit.csvLog(file, header)`

- 创建时**覆盖原文件**，写入 UTF-8 BOM 和 header。
- `append(cols)` 同步追加一行，自动处理引号、逗号等 CSV 转义。
- 断点续跑需要保留旧文件时不要再次用同一文件初始化；多实例不要共享固定路径。

### `kit.notify(cfg, title, fields)`

企微 Markdown 群机器人辅助通知：

```js
await kit.notify({ enable: true, url: webhook }, '任务完成', ['完成 10 项']);
```

- enable 为 false 或 URL 为空时不发送。
- 网络异常返回 false，不阻断主任务。
- 通知不能作为业务成功凭证，也不要把密码、Cookie、完整 Webhook key 写入日志。
- 需要可靠检查 HTTP/业务结果的请求使用 `kit.request()`。
