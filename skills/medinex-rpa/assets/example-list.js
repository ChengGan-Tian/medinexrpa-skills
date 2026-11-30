// 完整示例：搜索 → 翻页 → 逐条处理，带断言和失败隔离。
// 用来参考"驱动怎么写、断言怎么放"，不要直接当产品脚本用。
//
// 关键点：
//   · 业务层只出现 SEL 和驱动函数
//   · 每个动作后面都有一次回读
//   · 单条失败不影响后续，但会截图并计入 failed

/* ══════════════ 1. 配置 ══════════════ */

const CONFIG = {
  readySelector: '#ready',
  rowSelector: '.result-row',
  emptySelector: '.empty',
  maxPages: 3,
};

const SEL = {
  searchInput: 'input[placeholder="请输入关键词"]',
  searchButton: 'button:has-text("查询")',
  nextButton: 'button:has-text("下一页")',
  sortSelect: 'input[placeholder="请选择排序"]',
};

export const meta = {
  name: '示例：列表抓取',
  description: '按关键词搜索并逐条处理；用于演示三段式和断言写法',
  useCurrentPage: true,
  params: [
    { key: 'keyword', label: '关键词', type: 'text', required: true },
    { key: 'maxItems', label: '最多处理', type: 'number', default: 20 },
    { key: 'dryRun', label: '只预览', type: 'checkbox', default: false },
  ],
  metrics: [
    { key: 'done', label: '完成', tone: 'ok', primary: true },
    { key: 'failed', label: '失败', tone: 'danger' },
  ],
};

/* ══════════════ 2. 站点适配 ══════════════ */

const PROFILE = {
  dropdown: { container: '.list-dropdown', item: '.list-dropdown__item', maxDistance: 500 },
  button: { disabledClass: 'is-disabled' },
  signals: { loading: /加载中/, success: /成功/, failed: /失败/ },
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 给「紧贴这个输入框」的下拉打标记，避免读到别的下拉 */
async function markDropdownFor(page, trigger) {
  const box = await trigger.boundingBox().catch(() => null);
  if (!box) return false;
  return page.evaluate(({ x, y, h, container, maxDistance }) => {
    document.querySelectorAll('[data-rpa-dropdown]').forEach((el) => el.removeAttribute('data-rpa-dropdown'));
    let best = null;
    let bestDistance = Infinity;
    for (const el of document.querySelectorAll(container)) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      const distance = Math.abs(rect.left - x) + Math.abs(rect.top - (y + h));
      if (distance < bestDistance) {
        bestDistance = distance;
        best = el;
      }
    }
    if (!best || bestDistance > maxDistance) return false;
    best.setAttribute('data-rpa-dropdown', '1');
    return true;
  }, { x: box.x, y: box.y, h: box.height, container: PROFILE.dropdown.container, maxDistance: PROFILE.dropdown.maxDistance });
}

async function waitDropdownFor(page, trigger, timeoutMs = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await markDropdownFor(page, trigger)) return true;
    await page.waitForTimeout(120);
  }
  return false;
}

/** 下拉选择：点开 → 等展开 → 点中 → 回读，不一致重试 */
async function selectOption({ kit, page, trigger, want, label, log, optional = false }) {
  const value = String(want || '').trim();
  if (!value) return false;

  const triggerLocator = page.locator(trigger).first();
  let texts = [];

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await kit.press('Escape').catch(() => {});
    await page.waitForTimeout(150);
    await kit.click(trigger);

    if (!(await waitDropdownFor(page, triggerLocator))) {
      log(`${label}下拉没有展开，重试`, 'warn');
      continue;
    }

    const items = page.locator(`[data-rpa-dropdown="1"] ${PROFILE.dropdown.item}`);
    const current = (await items.allTextContents()).map((text) => text.trim()).filter(Boolean);
    if (!current.length) continue;
    texts = current;

    const index = current.findIndex((text) => text === value);
    if (index < 0) break;

    await items.nth(index).click({ timeout: 8000 });
    await kit.press('Escape').catch(() => {});
    const applied = await triggerLocator.inputValue().catch(() => '');
    if (String(applied).trim() === value) {
      log(`${label}：${applied}`, 'info');
      return true;
    }
    log(`${label}点了「${value}」没生效，重试`, 'warn');
  }

  const message = texts.length
    ? `${label}没有「${value}」选项（页面可选：${texts.join('、')}）`
    : `${label}点了「${value}」但显示值没有变`;
  if (optional) {
    log(`${message}，跳过`, 'warn');
    return false;
  }
  throw new Error(message);
}

async function waitButtonState(locator, state, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const ready = await locator
      .evaluate((el, cls) => !el.disabled && !el.classList.contains(cls), PROFILE.button.disabledClass)
      .catch(() => false);
    if (state === 'ready' ? ready : !ready) return true;
    await sleep(180);
  }
  return false;
}

/* ══════════════ 3. 业务 ══════════════ */

export async function run({ page, params, kit, log, screenshot, progress, checkpoint }) {
  const keyword = String(params.keyword || '').trim();
  if (!keyword) throw new Error('关键词不能为空');
  const maxItems = Math.max(1, Number(params.maxItems) || 20);
  const dryRun = Boolean(params.dryRun);
  const summary = { done: 0, failed: 0, pages: 0 };

  await kit.step('搜索', async () => {
    await kit.waitElement(CONFIG.readySelector);
    await kit.fill(SEL.searchInput, keyword);
    await kit.click(SEL.searchButton);
    await kit.waitForListReady({ rowSelector: CONFIG.rowSelector, emptySelector: CONFIG.emptySelector });
  });

  for (let pageIndex = 0; pageIndex < CONFIG.maxPages; pageIndex += 1) {
    await checkpoint();
    const rows = page.locator(CONFIG.rowSelector);
    const count = await rows.count();
    if (!count) {
      log(`第 ${pageIndex + 1} 页没有结果，停止`, 'warn');
      break;
    }

    const limit = Math.min(count, maxItems - summary.done - summary.failed);
    for (let i = 0; i < limit; i += 1) {
      await checkpoint();
      const row = rows.nth(i);
      const title = (await row.innerText().catch(() => '')).trim().slice(0, 60);

      if (dryRun) {
        log(`预览 ${pageIndex + 1}-${i + 1}：${title}`);
        continue;
      }

      try {
        await kit.step(`处理 ${title || `${pageIndex + 1}-${i + 1}`}`, async () => {
          await kit.click(row);
          // 动作之后必须回读，拿不到证据就当失败
          const applied = await page.locator('.detail-title').first().innerText().catch(() => '');
          if (!applied.trim()) throw new Error('详情没有打开');
        });
        summary.done += 1;
      } catch (err) {
        summary.failed += 1;
        await screenshot(`失败_${pageIndex + 1}_${i + 1}`).catch(() => {});
        log(`失败：${title}（${String(err?.message || err).split('\n')[0]}）`, 'warn');
      }
      progress({ ...summary });
    }

    if (summary.done + summary.failed >= maxItems) break;
    if (dryRun) break;

    const next = page.locator(SEL.nextButton);
    if (!(await next.count()) || !(await next.first().isEnabled().catch(() => false))) {
      log('没有下一页，停止', 'info');
      break;
    }
    await next.first().click();
    await kit.waitForListReady({ rowSelector: CONFIG.rowSelector, emptySelector: CONFIG.emptySelector });
    summary.pages += 1;
  }

  return { keyword, ...summary };
}
