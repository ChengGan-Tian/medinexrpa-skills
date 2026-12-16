# 新脚本从 0 到可用：完整流程

按顺序走，每一步都有产出物；没有产出物就不要进入下一步。

```text
① 业务确认 → ② 现场勘测 → ③ 单步探针 → ④ 写脚本 → ⑤ 假接口+dryRun
→ ⑥ 断言与证据 → ⑦ run_steps 验收 → ⑧ 真跑一条 → ⑨ 交付
```

---

## ① 业务确认（10 分钟，不动代码）

必须回答，缺任何一条都先问：

```text
输入      接口？Excel？手工参数？一次多少条？
触发      手动？定时？多久轮询？
成功标准  页面上出现什么才算成功（不是"点完了"）
失败处理  回写什么？重试几次？谁能人工介入？
副作用    会不会真发布/删除/付款？有没有测试账号？
权限      账号有没有这个功能（没有就别写，写了也跑不通）
```

判断标准：第 ① 步没答案的问题，后面一定会以返工的形式出现。

## ② 现场勘测（30–40 分钟，只读）

```text
open_url            打开目标页
query               按 CSS 查元素：数量、文本、value、class、可见/可点、位置
evaluate            读 property（value 是 property，outerHTML 看不到）
dom_dump html       弹框、下拉、上传组件各 dump 一次，存到 out/<站点>/
snapshot            可交互元素 + ref
```

产出《站点地图》：

| 步骤 | 动作 | 目标元素 | 完成信号 |
|---|---|---|---|
| … | … | … | 必须是可读的状态，不是"看起来对了" |

同时记录结构陷阱：

```text
下拉选项在组件内部还是 body？
单选/多选/可搜索，DOM 一样吗？
上传 input 一直在 DOM，还是点按钮才创建？
弹框有几个变体（不同入口标题/tab 不同）？
必填项、校验文案
```

## ③ 单步探针（每个难点 5–10 分钟）

只挑 3–5 个最不确定的点。探针脚本只做一步：

```js
export const meta = { name: '探针·上传', useCurrentPage: true, params: [{ key: 'file', type: 'text' }] };
export async function run({ params, kit, page, log }) {
  log('之前：' + JSON.stringify(await readState(page)));
  await kit.uploadByTrigger('button:has-text("上传")', params.file);   // 或 kit.upload(input, file)
  await page.waitForTimeout(2000);
  log('之后：' + JSON.stringify(await readState(page)));
}
```

MCP 也能直接做单步：

```jsonc
upload_file { trigger: "button:has-text('上传')", files: ["D:/a.jpg"] }
query       { selector: ".list-dropdown:visible" }
```

跑通一个再进下一个。**不要把所有难点塞进主流程一起调。**

每个探针顺手记一下三段耗时：

```text
动作耗时（点击/填值/选文件）
等待耗时（从动作到完成信号）
回读耗时（读结果）
```

先量再改；哪个占大头就查哪个，不要用更长的 sleep 或超时掩盖。一次只验一个组件，不要和主流程一起改。

## ④ 写脚本（1–1.5 小时，三段式）

复制 `assets/script-template.js`（84 行骨架），按三层填：

```text
配置      CONFIG / SEL（元素库）/ meta
站点适配  PROFILE（事实）+ 只写这个站点用到的驱动
业务      接口 → 填表/操作 → 断言 → 回写
```

硬规矩：

```text
业务层不出现 DOM 选择器
站点字符串（class、文案）只出现在 PROFILE / SEL
每个动作后面跟一次读取
必需项失败 throw，可选项失败 warn 并写清原因
```

## ⑤ 假接口 + dryRun（30 分钟）

```bash
node tools/mock/<site>-api.mjs        # 每个站点一个；已有示例见 tools/mock/
```

从 0 写假接口时，覆盖四种返回：正常（两种数据形态）、空数据、达上限、异常。

```text
baseUrl=http://127.0.0.1:8899 + dryRun:true
```

判定：日志里每个必需项都有一行带**真实值**的输出，而不是"没有报错"。

## ⑥ 断言与证据（20 分钟）

```js
kit.assert(applied === want, '字段已生效', applied, '字段没有生效');
kit.evidence('结果地址', src);
```

原则：`assert` 的 message 描述"校验什么"，最后一个参数是失败时的报错。

## ⑦ run_steps 验收（10 分钟）

```jsonc
run_steps { runId }
```

看三样：

```text
每步耗时（哪一步慢）
断言结果（哪条断言在兜底）
证据值（是不是真实值，不是"点了就算"）
```

## ⑧ 真跑一条（10 分钟，需要明确许可）

```text
dryRun=false → maxItems=1 → 看页面 + 回写状态 → 再放量
```

许可要具体到动作和环境；"测试一条"不等于"可以批量"。

## ⑨ 交付（10 分钟）

```text
部署：node tools/deploy-scripts.mjs <script.js>
说明：改了哪些文件、跑了哪些验证、是否触碰真实环境
已知限制：写具体，例如"外部名称必须与平台一致，否则按包含匹配并告警"
```

---

## 时间预算

| 站点类型 | 预计 |
|---|---|
| 结构简单（表单 + 提交） | 2–3 小时 |
| 复杂（弹框 + 上传 + 异步刷新） | 4–6 小时 |

超出预算时，先回头检查：是不是跳过了 ② 或 ③。

## 完成判定

```text
□ 站点地图每一步都有可读的完成信号
□ 最难的三步各有一次探针记录
□ 选择器都对着 dump 的 DOM 核过，没有猜的
□ 每个"成功"日志前都有一次读取
□ mock 的四种返回都试过（正常/空/上限/异常）
□ 两种数据形态 dryRun 都通过
□ run_steps 里断言和证据齐全
□ 明确写了哪些情况不回写
□ 已知限制写进交付说明
```
