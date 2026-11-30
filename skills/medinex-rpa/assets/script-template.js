// 三段式骨架。把 TODO 换成业务，其余保持不动。
//
//   1. 配置     CONFIG / SEL / meta
//   2. 站点适配 PROFILE（只放站点事实）+ 用到的驱动
//   3. 业务     run()
//
// 完整示例见 assets/example-list.js（搜索 + 分页 + 断言）。
//
// 硬规矩：
//   · 业务层不出现 DOM 选择器，只用 SEL 和驱动
//   · 每个"成功"必须有一次读取作为证据，读不到就 throw
//   · 可选项失败 warn 跳过，必需项失败 throw

/* ══════════════ 1. 配置 ══════════════ */

const CONFIG = {
  readySelector: '#ready',
  timeoutMs: 30_000,
};

/** 元素库：只回答"在哪" */
const SEL = {
  ready: '#ready',
  submit: 'button:has-text("提交")',
};

export const meta = {
  name: '新脚本',
  description: '说明用途、前置条件和结果',
  useCurrentPage: true,
  params: [
    { key: 'dryRun', label: '只预览（不提交）', type: 'checkbox', default: false },
  ],
  metrics: [
    { key: 'done', label: '完成', tone: 'ok', primary: true },
    { key: 'failed', label: '失败', tone: 'danger' },
  ],
};

/* ══════════════ 2. 站点适配 ══════════════ */

/** 站点事实：站点改版只改这里。字段按实际用到的加，不要预先堆。 */
const PROFILE = {
  button: { disabledClass: 'is-disabled' },
  dialog: { visible: '.dialog:visible' },   // 换成实际组件库的弹框选择器
  signals: { success: /成功/, failed: /失败/ },
};

// 需要时从这里加驱动（下拉 / 弹框 / 上传 / 按钮状态），
// 可复制的实现见 assets/example-list.js 或已上线脚本的「站点适配」段。

/* ══════════════ 3. 业务 ══════════════ */

export async function run({ page, params, kit, log, screenshot, progress, checkpoint }) {
  if (!page.url().includes('/required-page')) throw new Error('请先进入指定页面');
  const dryRun = Boolean(params.dryRun);

  let done = 0;
  let failed = 0;

  await kit.step('准备', async () => {
    await kit.waitElement(CONFIG.readySelector, { timeout: CONFIG.timeoutMs });
  });

  // TODO: 取数据 / 循环
  await checkpoint();
  try {
    await kit.step('执行一次业务', async () => {
      // TODO: 动作
      // TODO: 断言 —— 读回结果，拿不到证据就 throw
      // const applied = await readSomething(page);
      // if (!applied) throw new Error('结果没有生效');
      if (dryRun) log('预览：不提交', 'warn');
    });
    done += 1;
  } catch (err) {
    failed += 1;
    await screenshot('失败').catch(() => {});
    log(`失败：${String(err?.message || err).split('\n')[0]}`, 'error');
  }

  progress({ done, failed });
  return { done, failed, dryRun };
}
