// 模板：给 opening 存档加字段 / 改进存档形状。
// 本文件不做运行时测试（capture 需要真实 CampusGame），只做编译期断言，
// 让「字段改名、入口签名变化」在 npx tsc --noEmit 阶段就失败，模板不会悄悄过期。
// 操作步骤见同目录 README「存档加字段」；验：npx tsc --noEmit && npm run check:opening
import type {OpeningSave} from '../../src/opening/contracts';
import {
  OPENING_SAVE_KEY,
  captureOpeningSave,
  isCurrentOpeningRevision,
  parseOpeningSave,
} from '../../src/opening/persistence';

// 必填字段清单：加字段时把名字加进来；名字写错 tsc 立刻失败。
const REQUIRED_KEYS = [
  'version',
  'mode',
  'worldRevision',
  'savedAt',
  'story',
] as const satisfies readonly (keyof OpeningSave)[];

void [OPENING_SAVE_KEY, parseOpeningSave, captureOpeningSave, isCurrentOpeningRevision, REQUIRED_KEYS];
