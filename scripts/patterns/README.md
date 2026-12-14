# 复用模板（复制，不要重写）

每类活都只该做一次。拷贝 → 改 3 处 → 跑一行验证。

| 场景 | 复制这个 | 改哪几处 | 验 |
|---|---|---|---|
| 加一个验证脚本 | `scripts/tpl-check.ts` → **同目录** `scripts/check-<topic>.ts` | `CAPTION`、`body` 里的 `ok()` | `npx tsx scripts/check-<topic>.ts` |
| opens 存档加字段 | `tpl-save-revision.ts` + 下面 5 步 | 字段名 + `parse`/`capture` | `npx tsc --noEmit && npm run check:opening` |
| 加一个 agent 工具 | `tpl-agent-tool.mjs` + 下面 6 步 | `agentTools` 一条 + endpoint | `npm run check:agent-tools` |

## 存档加字段（src/opening）

1. `src/opening/contracts.ts`：加字段，可缺省用 `?:`，别直接改 `version`（改 version = 旧存档全废）。
2. `src/opening/persistence.ts` 的 `parseOpeningSave`：新字段必须校验，非法一律 `return null`；旧存档用 `=== undefined` 补默认值（参照 `runtime` 的处理）。
3. `captureOpeningSave`：写入新字段，**只克隆不共享引用**（参照 `story:{...story,events:[...story.events]}`）。
4. `tpl-save-revision.ts` 的 `REQUIRED_KEYS`：把新字段名加进去，名字错 tsc 就报。
5. `scripts/check-opening-state.ts` 补一条「缺字段被拒」的断言。

## 加 agent 工具（scripts/）

1. schema 用 `object({...})`；要必填就 `{...object({...}),required:[...]}`。
2. `agent-tools.mjs` 的 `agentTools` 里加一条：`{name:'campus_<verb>', description, inputSchema, method, path}`。
3. 走指令流：加 `directive:'walkTo'` + `directiveDurationMs`，**并同步 `directiveArgs()` 的 `allowed`**（最容易漏的一步）。
4. `agent-server.mjs` 实现对应 endpoint；`/act` 只有既有指令走这里。
5. `capabilities()` 的 `endpoints`/`limits` 文案同步，客户端靠它发现能力。
6. 跑 `npm run check:agent-tools`，再用 `node scripts/patterns/tpl-agent-tool.mjs` 过一遍字段约定。

## 为什么模板不会过期

模板都在 `scripts/` 下，落在 `tsconfig.json` 的 `include` 范围里，`npm run build`（`tsc --noEmit`）会编译它们。真实 API 改名、签名变化 → 构建红 → 必须改模板。模板不是文档，是编译对象。

`scripts/tpl-check.ts` 放在 `scripts/` 根目录（不是 `patterns/` 子目录）就是为了**同目录拷贝后导入路径仍然正确**——实测过：放到子目录再拷到 `scripts/`，`../src/...` 会解析错。

`npm run check:patterns` 已接进 `check:all`，所以 `.mjs` 模板（tsc 不覆盖）也不会悄悄过期。

## 自检

```bash
npm run check:patterns   # 模板能跑 + 工具字段合规 + README 引用的路径都存在
```
