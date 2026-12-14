// 模板：新增一个验证脚本。复制本文件 → scripts/check-<topic>.ts（同目录，导入路径不用改）→ 改 CAPTION 和 body。
// 约定（沿用现有 85 个 check）：node/tsx 直接跑、零测试框架、失败用 assert 抛、成功打印一行 JSON。
// 验：npx tsx scripts/check-<topic>.ts
import assert from 'node:assert/strict';
import {OPENING_SAVE_KEY} from '../src/opening/persistence';

const CAPTION = 'pattern-example';
let checks = 0;

function ok(condition: unknown, label: string): void {
  checks += 1;
  assert.ok(condition, label);
}

function report(summary: Record<string, unknown>): void {
  console.log(JSON.stringify({check: CAPTION, checks, ...summary}));
}

// ---- body：只导入真正需要的模块，只断言会真的坏掉的东西 ----
ok(OPENING_SAVE_KEY === 'hku.opening.v1', 'opening save key is versioned');
// 例：ok(parseOpeningSave(raw) === null, 'rejects save without worldRevision');

report({key: OPENING_SAVE_KEY});
