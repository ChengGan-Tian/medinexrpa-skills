# 手机脚本开发指南

## 脚本结构

```js
export const meta = {
  name: '脚本名称',
  description: '一句话说明',
  params: [
    { key: 'keyword', label: '关键字', type: 'text', default: '', required: true },
    { key: 'dryRun', label: '只预览', type: 'checkbox', default: false },
  ],
  metrics: [
    { key: 'done', label: '完成', primary: true, tone: 'ok' },
  ],
};

export async function run({ device, kit, params, log, screenshot, progress, checkpoint, signal }) {
  // 业务代码
  return { done: 1 };
}
```

参数类型：`text`、`number`、`password`、`checkbox`、`select`（配合 `options`）。

## device：设备动作

| 方法 | 说明 |
|---|---|
| `device.serial` / `device.name` | 序列号 / 显示名 |
| `device.info` | 型号、系统、分辨率、电量等 |
| `device.wake()` | 亮屏 + 尝试上滑解锁 |
| `device.home()` / `back()` / `recents()` | 系统键 |
| `device.press(key)` | `enter`、`delete`、`volumeUp` 或原生 `KEYCODE_*` |
| `device.launch(pkg)` | 启动应用 |
| `device.forceStop(pkg)` | 强制停止 |
| `device.currentApp()` | 当前前台 `{ package, activity }` |
| `device.find(selector, { timeout })` | 找控件，返回元素；找不到抛错 |
| `device.findAll(selector)` | 找全部，返回数组 |
| `device.exists(selector)` | 是否存在，返回布尔 |
| `device.waitFor(selector, { timeout, interval })` | 等控件出现 |
| `device.waitGone(selector, { timeout })` | 等控件消失 |
| `device.tap(selector)` / `device.tap(x, y)` | 点击 |
| `device.longPress(selector, ms)` | 长按 |
| `device.type(text)` | 往当前焦点输入 |
| `device.setText(selector, text)` | 点击 + 清空 + 输入 |
| `device.clearText(selector)` | 清空输入框 |
| `device.swipe('up'\|'down'\|'left'\|'right', { duration })` | 滑动 |
| `device.scrollTo(selector, { max })` | 反复滑动直到出现 |
| `device.screenshot(path)` | 保存截图 |
| `device.shell(...args)` | 执行 adb shell 命令（高级用法） |
| `device.findImage(template, opts)` | 模板匹配找图，返回坐标和置信度 |
| `device.findOcr(text, opts)` | OCR 找文字，返回坐标和置信度 |
| `device.ocr(opts)` | 整屏 OCR，返回文字和词坐标 |

元素对象：

```js
const el = await device.find({ text: '搜索' });
el.text;      // 文本
el.desc;      // content-desc
el.id;        // resource-id
el.bounds;    // { x1, y1, x2, y2, width, height }
el.center;    // { x, y }
await el.tap();
await el.longPress(800);
await el.type('火锅');
```

## 选择器

字符串等价于「文本包含」：

```js
await device.find('搜索');
```

对象支持组合条件：

```js
await device.find({ text: '登录' });                       // 文本完全相等
await device.find({ textContains: '登录' });               // 文本包含
await device.find({ textRegex: '^\\d+$' });                // 正则
await device.find({ id: 'et_search' });                    // 完整 id 或 :id/et_search
await device.find({ desc: '返回' });                       // content-desc
await device.find({ className: 'android.widget.Button' });
await device.find({ clickable: true, enabled: true });
await device.find({ textContains: '关注', index: 1 });      // 第 2 个
await device.find({ package: 'com.ss.android.ugc.aweme' });
```

XPath（由 `xpath` + `@xmldom/xmldom` 求值）：

```js
await device.find({ xpath: '//node[@text="搜索"]' });
await device.findAll({ xpath: '//node[contains(@text,"关注")]' });
```

注意：XPath 每次都会重新解析 XML，能用文本/id 时优先用普通选择器。

## kit：脚本工具

```js
await kit.step('打开搜索页', async () => {
  await kit.tap('搜索');
  await kit.waitFor({ id: 'et_search' });
});

await kit.setText({ id: 'et_search' }, '火锅');
await kit.press('enter');
```

| 方法 | 说明 |
|---|---|
| `kit.step(name, fn)` | 步骤日志 + 失败时把步骤名带进错误 |
| `kit.retry(fn, { times, delay, label })` | 基于 p-retry 的重试 |
| `kit.assert(condition, message)` | 断言 |
| `kit.sleep(ms)` | 可被停止信号中断的等待 |
| `kit.withTimeout(fn, ms, label)` | 超时保护 |
| `kit.waitFor` / `waitGone` / `exists` | 透传 device |
| `kit.tap` / `longPress` / `setText` / `type` / `clearText` | 透传 device |
| `kit.swipe` / `press` / `back` / `home` | 透传 device |
| `kit.launch` / `forceStop` / `currentApp` | 透传 device |
| `kit.text(selector)` / `texts(selector)` | 读文本 |
| `kit.scrollTo(selector)` | 滚动查找 |
| `kit.screenshot(label)` | 截图并写入本次运行目录 |
| `kit.appendJsonl(file, value)` | 逐条落盘，适合断点续跑 |
| `kit.readJsonl(file)` | 读回 JSONL |
| `kit.saveJson` / `readJson` | 读写 JSON |
| `kit.httpJson(url, options)` | 带超时的 JSON 请求 |
| `kit.pool(items, worker, options)` | 同进程内 N 路异步并发池（支持重试/失败隔离/串行回调） |
| `kit.excel.open({ path, headers?, widths? })` | Excel 会话：`writeRow` / `writeRows` / `writeCells` / `cellText` / `cellLink` / `rowFilled` |
| `kit.excel.read` / `readRows` / `writeCell` | 整表快捷读写（旧 `kit.readExcel` / `readExcelRows` / `writeExcelCell` 保留） |
| `kit.waitUntil(reader, predicate, options)` | 轮询读取直到条件成立；超时抛 `KIT_TIMEOUT`，响应取消 |
| `kit.errText / escapeRegExp / normalizeText / clampText / parseCnNumber` | 文本与错误处理工具 |
| `kit.date.parse / format / formatDuration / isSameOrAfter / diffDays` | 日期解析、比较与时长格式化（基于 dayjs） |

> Web 与 Mobile 共用的 core API（文本、日期、等待与并发、Excel、状态、台账、CSV、通知、AI 对话、HTML 解析、文件锁）命名空间与旧平铺别名见 [kit-core.md](kit-core.md)；推荐新脚本使用 `kit.text.*`、`kit.date.*`、`kit.excel.*`、`kit.state.*`、`kit.csv.log`、`kit.ledger.create`、`kit.ai.chat`、`kit.html.*`、`kit.lock.*`，旧平铺写法继续可用。
>
> kit 回归测试：`node tools/test-kit.mjs`（或 `npm run test:kit`），不依赖真机；同步 core 后建议与 Web 侧测试一起跑一遍。
| `kit.scrollAndSettle(direction, { probe, read, ... })` | 滑一屏并等列表停稳；返回是否真的移动了 |
| `kit.scrollUntil(direction, { read, match, onScreen, maxScrolls, probe })` | 循环读屏 + 滚动直到 `match` 命中或到底 |
| `kit.aiChat({ baseUrl, apiKey, model, system, prompt })` | OpenAI 兼容 Chat Completions，返回回复文本 |
| `kit.findImage(file, opts)` | 模板匹配 |
| `kit.tapImage(file, opts)` | 找图并点击 |
| `kit.findOcr(text, opts)` | OCR 找字 |
| `kit.tapOcr(text, opts)` | OCR 找字并点击 |
| `kit.ocr(opts)` | 整屏 OCR |

## 找不到控件时：图像 / OCR

```js
// 模板匹配（图标、固定按钮）
const match = await kit.findImage('assets/wechat.png', { threshold: 0.9 });
log(`命中 ${match.confidence} @ ${match.center}`);
await kit.tapImage('assets/wechat.png', { threshold: 0.9 });

// OCR（纯文字 / Canvas / 游戏界面）
const hit = await kit.findOcr('设置');
await kit.tapOcr('设置');
log(await kit.ocr()); // 整屏文字
```

优先级建议：`text/id/desc` → 模板匹配 → OCR。

## 运行控制

```js
export async function run({ kit, signal, checkpoint, progress, log }) {
  for (const item of items) {
    await checkpoint();           // 用户点「停止」时在这里抛错
    await kit.step(`处理 ${item}`, async () => { /* ... */ });
    progress({ done: ++count }); // UI 实时指标
  }
}
```

`checkpoint()` 会检查停止信号；`kit.sleep` / `kit.retry` 内部也会检查。
停止是协作式的：不会强行杀进程，当前步骤结束后退出。

## 失败现场

失败时运行器会自动：

```text
<runDir>/<设备>/<时间>_<错误>.png   失败截图
<runDir>/<设备>/fail-ui.xml         失败时的界面树
<runDir>/run.log                    完整日志
```

排查顺序建议：截图 → `fail-ui.xml` 里搜文字 → 「当前应用」→ 是否被 Appium 占用。

## 中文输入

**镜像页手动输入不需要装输入法。** 直接点画面里的输入框，手机会自己弹出输入法；
键盘按键会通过 scrcpy 映射到手机，Ctrl+V 还可以把电脑剪贴板内容粘进去。

**脚本里的 `device.setText()` / `kit.setText()`** 走 adb：
ASCII 直接 `input text`；中文需要先在设备页安装一次 ADBKeyboard，
或者改用镜像页手动输入。

## Appium 冲突

如果手机上跑着 Appium，`io.appium.uiautomator2.server` 会独占 UiAutomation，
读取界面树会被系统杀掉。应用会：

```text
设备卡片显示「Appium 占用」
详情里提供「停止 Appium 服务」
界面树读取失败时直接说明冲突包名
```

停止 Appium 会中断当前 Appium 会话，需要时重新启动即可。

## 界面树快速通道

本项目默认在设备端常驻 `u2.jar` 读界面树（100~200ms），失败自动回退系统 dump（3~5s）。

- 常驻服务运行期间，手动执行 `adb shell uiautomator dump` 会返回 `Killed`，这是正常的
- 和 Appium 一样，同一台设备同一时间只能有一个 UiAutomation 持有者
- 脚本不需要改；但 `findAll` 的节点数量和顺序可能和旧版本不同，优先按 text / id / desc 定位
- 原理、方案对比、回退机制和列表遍历模式见 `docs/fast-inspector.md`

## 常见问题

**找不到控件**

```js
log(await kit.texts({ visible: true }));   // 先看界面有什么
```

或者打开设备详情 → 抓取界面树，搜索关键字。

**点击没反应**

控件可能被遮挡或不可点击。先 `tap` 中心点，再确认页面是否变化；
列表项可以点父节点或直接用坐标。

**输入框内容没清空**

`setText` 会按元素文本长度发送删除键。如果输入框有掩码/提示文字，
先用 `clearText`，或改成点击后全选删除。

**脚本跑一半失败**

看 `run.log` 最后几行和失败截图；如果是 `uiautomator dump` 超时，
确认屏幕亮着、没有被其他自动化工具占用。
