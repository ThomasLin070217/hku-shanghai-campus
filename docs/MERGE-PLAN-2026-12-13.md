# HKU Shanghai Campus：本地 v9.0.0 与线上 v9.2.3 合并方案

- 状态：**待 Codex 审查，尚未实施**
- 日期：2026-12-13
- 仓库：`/Users/thomaslin/Documents/ChatGPT/shanghai campus`
- 本地基线：`79629fc0736c`（v9.0.0，工作区约 97 个已跟踪修改、57 个未跟踪条目，不含本方案文档）
- 线上基线：`24777e80f0fe`（v9.2.3，https://thomaslin070217.github.io/hku-shanghai-campus/）
- 目标版本：**v10.0.0 · Unified Edition**

---

## 0. TL;DR

**结论：可以做，但不应该用一次 `git merge` 交付。**

本地与线上不是两条可以直接合并的分支：本地停在 v9.0.0，线上已经往前走了 162 个提交；本地还有大量未提交、未跟踪的视觉和交互改动。实测直接合并会产生 **30 个冲突文件**，另有 13 个文件会被 Git 自动合并但语义仍需人工检查。

推荐路线：

> **以线上 v9.2.3 为唯一代码底座，把本地改动拆成 7 个可独立验收的功能增量（另加基线），逐批移植到独立集成分支，最后以 v10.0.0 发布。**

这条路线的核心不是“解决 30 个冲突”，而是：

1. 先冻结本地工作区，保证任何试验都可回退；
2. 从 `origin/main` 新建集成分支，不碰本地脏工作区；
3. 按“基础设施 → 页面/菜单 → 世界/性能 → B4/B6 → 章节流程 → 资产 → 发布”分批移植；
4. 每批都过类型检查、定向 `check:*`、截图和提交；
5. 最后统一重生成 GLB、场景目录、证据 JSON，不手工合并生成物；
6. 全量验收后 PR 到 `main`，由现有 Pages workflow 发布。

预计投入：**5–7 个工作日**（不含 Codex 复审和视觉返工）。最大风险不是编译，而是章节状态机、B4 双谜题、移动端/全屏 CSS 和 31 MB payload 门禁。

---

## 1. 现状核对

### 1.1 本地

| 项目 | 现状 |
|---|---|
| 分支 | `main`，`HEAD=79629fc0736c` |
| 相对线上 | `0` 个本地提交，落后 `162` 个提交 |
| 工作区 | 约 97 个 tracked 修改，57 个 untracked 条目（不含本方案文档） |
| 类型检查 | `npm run typecheck` 通过 |
| 最近 dist | 2026-12-13 11:31，但 15:34 仍有新截图，dist 不一定对应当前工作区 |
| 视觉状态 | 全屏品牌章节页、第一章 5 个节拍卡（底层 8 个可进检查点）、B4 物理键盘墙、草坪双信标、roll_call 报平安 |
| 代码状态 | 大量改动未提交，直接 merge/rebase 都有丢失风险 |

本地已经做出的、线上没有的关键增量：

- 全屏章节选择页：HKU / CDS 品牌、`BARRIER 2030`、四章卡片、检查点对话框；
- B4 键盘墙：三级台阶、8 枚可拾取金键帽、座位、恢复面板、物理交互；
- 草坪 Guardian Link 双信标与行为；
- `roll_call` 阶段：学生跑出后先点名，玩家按 F 报平安，再进片尾；
- 暂停时停止 WebGL 主循环、`viewer.invalidate()`、延迟纹理；
- 部分街景/氛围/路径灯光、脚步与声学增强；
- 章节页和 `?experience=opening` 的本地入口。

### 1.2 线上 v9.2.3

| 项目 | 现状 |
|---|---|
| URL | https://thomaslin070217.github.io/hku-shanghai-campus/ |
| 标题 | `HKU: Barrier 2030` |
| 版本 | v9.2.3 / `24777e80f0fe` |
| 部署 | GitHub Pages，`assets/main-DK9aL2NP.js` |
| 存档 | 自动恢复，暂停页显示 Continue / 章节 / 设置 / VITALS / CURRENT OBJECTIVE |
| 音频/包体 | 统一 mixer；payload 30.99 MB，门禁上限 31.00 MB |
| 移动端 | 44px 触控、安全区、全屏、暂停菜单焦点管理 |
| 新内容 | prologue、B6 电梯/五楼办公室、52 键帽 B4、High Table、crowd runout、四塔 finale、58 m 片尾 crane |

线上 9.2.3 新增的源码模块（本地没有）：

```text
src/agent/localTools.ts
src/build-version.d.ts
src/campaign/finaleLightShow.ts
src/opening/b4Office.ts
src/opening/chapterMenu.ts
src/opening/crowdArrivals.ts
src/opening/crowdDirector.ts
src/opening/crowdWalk.ts
src/opening/fullscreen.css
src/opening/fullscreen.ts
src/opening/fullscreenPlan.ts
src/opening/lift.ts
src/opening/prologue.css
src/opening/prologue.ts
src/opening/prologueTimeline.ts
src/opening/prologueVisuals.ts
src/opening/prologueVoice.ts
src/opening/touch.css
src/opening/touchControls.ts
src/opening/touchInput.ts
src/version.ts
```

线上没有删除 `src` 文件，所以本地新增模块理论上都能挂到新底座上；真正的冲突在“同一文件的两套改法”和“同一流程的两套实现”。

### 1.3 直接合并试验

只对已跟踪改动做了诊断性合并，不包含 57 个未跟踪文件：

```bash
git stash create
# 8afc7acfc0e21cf1269726570ef0bb322e529d2e

git merge-tree --write-tree --messages \
  origin/main 8afc7acfc0e21cf1269726570ef0bb322e529d2e
```

结果：

- **30 个冲突文件**；
- 43 个本地脏文件与线上改动重叠；
- 其中 13 个会被 Git 自动合并，但需要语义审查；
- 本地 `HEAD` 是线上祖先，所以“分支分叉”不是冲突来源，冲突来自未提交改动；
- 57 个未跟踪路径在 `origin/main` 中都不存在，**没有 add/add 冲突**；但它们需要重新 import、重新挂载、重新测试。

直接合并的结论：**技术可行，但不可控。** 30 个冲突里包含 `main.ts`、`opening.css`、四个章节、5 个测试脚本，任何一个解错都会造成“能编译、不能玩”。

### 1.4 30 个冲突文件

```text
content/opening/en.ts
evidence/glass/geometry-material-checks.json
evidence/opening-implementation/routes.json
evidence/opening-implementation/scene-id-migration.json
index.html
package.json
scripts/check-campaign-b4.ts
scripts/check-campaign-sports.ts
scripts/check-campaign-walk.ts
scripts/check-chapter-select.ts
scripts/check-story-audio.ts
src/campaign/b4Chapter.ts
src/campaign/endingChapter.ts
src/campaign/lawnChapter.ts
src/campaign/sportsChapter.ts
src/exploration/controller.ts
src/gameplay/audio.ts
src/gameplay/sportsDoorCore.ts
src/gameplay/storyAudio.ts
src/levels/menu.ts
src/main.ts
src/model/observedFeatureRooms.ts
src/opening/agent.ts
src/opening/atmosphere.ts
src/opening/experience.ts
src/opening/gameShell.ts
src/opening/map.ts
src/opening/opening.css
src/opening/ui.ts
src/viewer/siteViewer.ts
```

其中 19 个 `src` 冲突，其余是内容、证据、测试、构建文件。

---

## 2. 为什么不直接 merge / rebase / cherry-pick

| 方案 | 做法 | 问题 | 结论 |
|---|---|---|---|
| A. 直接 merge | 把本地脏工作区 commit 后 merge `origin/main` | 30 个冲突；自动合并的章节状态可能语义错误；未跟踪模块不会自动接入 | **只做诊断，不作为交付** |
| B. 从线上重建，按功能移植 | 以 `origin/main` 为底座，逐批搬本地增量 | 工作量较大，但每一步可验收、可回退 | **采用** |
| C. 从本地 rebase 到线上 | 先提交本地，再 rebase 162 个提交 | 等于用本地旧文件重放 162 个提交，冲突面更大；会反复覆盖线上修复 | **拒绝** |
| D. cherry-pick 线上到本地 | 在旧底座上逐个 cherry-pick | 线上是 9.2.3 的连续演进，反向挑拣会丢失中间修复 | **拒绝** |
| E. 两套入口并存 | 保留本地版和线上版两个 URL | 不是“一个版本”，用户和测试都会分裂 | **拒绝** |

选择 B 的核心理由：

1. 线上 9.2.3 已经包含 B4/B6 空间关系、prologue、移动端、音频 mixer、payload 门禁、版本元数据，这些是更难重建的“底座”；
2. 本地增量主要是视觉/交互/叙事，适合以补丁方式重放，不适合反向覆盖；
3. 本地工作区未提交，先冻结再移植，比在一个脏树上解 30 个冲突安全；
4. 每批都能独立回滚，不会出现“合并到一半无法判断哪边坏了”。

---

## 3. 目标产品定义

### 3.1 一条主路径

目标不是“把两套功能都塞进去”，而是收敛成一条路径：

```text
标题/继续
  → prologue（线上 9.2.3）
  → 广场/B5
  → B4：键盘墙 + 8 枚金键帽 + 52 键帽输入
  → B6：电梯 + 五楼办公室
  → 草坪：Guardian Link / 双信标
  → 体育馆：crowd runout
  → roll_call：点名，玩家按 F 报平安
  → 四塔 finale + 片尾 crane + 制作名单
  → 章节选择 / 重玩
```

保留的入口：

- `?experience=opening`：主战役；
- `?experience=levels`：章节页；
- `?experience=lion-boss`、`?experience=macbook-lab`：独立体验；
- `?shell=1`、`?quality=low|high`、`?intro`、`?fresh=1`、`?checkpoint=...`：线上已有语义，不能丢。

### 3.2 内容取舍

| 内容 | 采用 | 说明 |
|---|---|---|
| 线上 prologue | 权威 | 本地不要另起一套开场 |
| 线上 B4 房间/B6 电梯/五楼办公室 | 权威 | 本地键盘墙适配新房间，不反向覆盖布局 |
| 线上 52 键帽/打字/点击 | 权威 | 本地 8 枚金键帽作为“物理拾取”附加输入 |
| 线上 crowd runout | 权威 | 本地 roll_call 接在 runout 之后 |
| 线上四塔 finale/58 m crane | 权威 | 本地只加“报平安”前置和片尾文案 |
| 线上移动端/全屏/暂停 | 权威 | 本地视觉在其规则内调整 |
| 本地全屏章节页 | 保留视觉 | URL 语义改用线上 `entryHref` |
| 本地 B4 台阶/座位/面板 | 保留交互 | 统一到线上谜题状态机 |
| 本地草坪双信标 | 保留视觉 | 不改线上交互规则 |
| 本地 roll_call | 保留 | 新增阶段，需改状态机和测试 |

### 3.3 目标状态机

以线上状态机为底，加入本地 `roll_call`：

```ts
export const CAMPAIGN_STAGES = [
  'b4_enter', 'b4_keyboard', 'b4_flip', 'b4_breaker', 'b4_connect',
  'to_lawn', 'lawn', 'to_sports', 'sports',
  'roll_call', 'ending', 'done',
] as const;

// 关键迁移
door_opened:    { from: 'sports',    to: 'roll_call' }
send_clearance: { from: 'roll_call', to: 'ending'    }
ending_finished:{ from: 'ending',    to: 'done'      }
```

配套规则：

- `ENDING_ENTRY.event = 'send_clearance'`，不是 `door_opened`；
- `campaignChapterOf('roll_call') = 'sports'`；
- `campaignRespawn('roll_call')` 必须回到 `roll_call`，不能静默跳到 `ending`；
- `checkpointForStage('roll_call')` 与 `checkpointForStage('sports')` 都要有确定映射；
- 任何“开门”事件只能发一次，任何“报平安”事件只能发一次；
- `door_opened` 的触发条件保留本地更严格的门槛：所有学生已出门且不再 moving，或 30 秒 runout cap 已到；
- `send_clearance` 只在 `roll_call`、未暂停、输入已启用、所有学生已出门时触发。

### 3.4 检查点决策

本地当前把 `roll_call` 映射到 `ending` 检查点，会导致“回检查点”直接进入片尾、跳过按 F 报平安。这是一个真实的行为缺口。

**推荐：新增 `roll_call` 检查点。**

- 位置：体育馆东门/点名区，面向学生队伍；
- `stage: 'roll_call'`；
- 章节页可以显示为第 6 个第一章检查点，也可以只在“回到本段起点”对话框中暴露；
- 如果 Codex 认为 UI 范围需要冻结，最低要求是：`campaignRespawn('roll_call')` 返回一个 `stage='roll_call'` 的 respawn 描述，而不是复用 `ending`。

### 3.5 URL 与存档兼容

必须保持：

- 存档键：`hku.campaign.v1`；
- `schemaVersion`：`1`，不因为加阶段而升级；
- 线上已有的 `?checkpoint=b4-office` / `b4_office` alias；
- `fresh=1`、`shell`、`quality`、`intro` 等查询参数；
- `playAgainUrl(search)` 保留当前查询参数；
- 章节页“继续”不误触 fresh，“重新开始”才带 `fresh=1`。

合并后的解析器要同时接受：

```text
v9.0.0 本地存档：... sports → roll_call → ending → done
v9.2.3 线上存档：... sports → ending → done
更早存档：... 没有 roll_call
```

建议新增一个很小的兼容测试 `scripts/check-campaign-compat.ts`，至少覆盖：

```ts
// 伪代码
read({ stage: 'sports' })
read({ stage: 'roll_call' })
read({ stage: 'ending' })
read({ stage: 'done' })
// 断言 campaignChapterOf / checkpointForStage / campaignRespawn 不抛错
```

不要求迁移旧存档文件，只要求**读得出来、不崩、不把玩家卡死**。

---

## 4. 分支与工作区方案

### 4.1 冻结本地

先在本地做快照，不直接在当前脏树上开工：

```bash
cd "/Users/thomaslin/Documents/ChatGPT/shanghai campus"

# 1) 文件系统快照（按全局备份规则）
tmutil localsnapshot

# 2) 另做一份完整副本，包含 untracked/evidence
#    先确认磁盘空间；不要把 node_modules 和 .git 复制进去
rsync -a --exclude node_modules --exclude .git \
  ./ ~/Backups/hku-shanghai-2026-12-13/

# 3) 把当前工作区变成可回退的 snapshot 分支
git switch -c wip/local-9.0-2026-12-13

# 4) 先提交所有 tracked 修改
git add -u
git commit -m "snapshot: local v9.0.0 tracked worktree (2026-12-13)"

# 5) 再按显式 allowlist 提交生产相关的新文件
#    不要 git add -A；不要提交 evidence/、presentation/、素材库/、.agent/、.claude/
git add src scripts content public assets/audio/kenney
git commit -m "snapshot: local v9.0.0 source additions"
```

注意：

- `evidence/` 351 MB、`presentation/` 25 MB、`assets/` 276 MB，不要整体进主仓；
- `素材库/` 里有坏链/缺失文件，不能作为发布资产；
- `presentation/HKU-Shanghai-presentation.pdf` 是交付物，不是运行时资产，放 Release/LFS/外部归档，不要塞进 `dist`；
- 如果不想在当前分支提交，可以先把工作区复制到独立目录再做 snapshot，但不要用 `git stash` 代替完整备份——它不包含 untracked。

### 4.2 建独立集成分支

```bash
git fetch origin
git worktree add ../hku-unified -b release/unified-10 origin/main
cd ../hku-unified
git status
npm ci
npm run typecheck
```

这样：

- 本地 snapshot 工作区保持原样，可随时对照截图和文件；
- 集成分支从干净的 `origin/main` 开始；
- 不在 `main` 上直接提交；
- 最后用 PR 合并，保留 review 记录。

本地新增文件不要用 `git checkout wip/... -- .` 整目录覆盖，否则会把本地旧版同名文件一起带回来。只读单个文件：

```bash
# 仅用于本地新增、线上不存在的模块
git show wip/local-9.0-2026-12-13:src/campaign/keyboardSeat.ts \
  > src/campaign/keyboardSeat.ts
```

已存在的同名文件一律按第 6 节的处置手工移植，不用 `checkout` 覆盖。

### 4.3 提交序列

| 提交 | 内容 | 验收 |
|---|---|---|
| `integrate/00-baseline` | 空提交或仅改版本占位，确认线上基线可跑 | `npm ci`、`typecheck`、`npm run play` |
| `integrate/01-foundation` | `package.json`、`VERSION`、`src/version.ts`、`index.html`、`entry.ts`、部署/版本检查 | `typecheck`、`build`、`check:version` |
| `integrate/02-shell` | 章节页、暂停菜单、URL builder、全屏/移动端 | `check:chapter-select`、`check:mobile`、`check:fullscreen`、`check:pause-menu` |
| `integrate/03-world` | 街景/氛围/灯光/性能/音频/声学 | `check:opening`、`check:payload`、截图 |
| `integrate/04-b4` | B4 键盘墙、8 金键帽、座位/恢复/面板、B6 接线 | `check:b4-office`、`check:b4-errand`、`check:campaign-b4`、`check:lift` |
| `integrate/05-campaign` | `roll_call` 状态机、sports/lawn/ending、存档兼容 | `check:campaign-playthrough`、`check:campaign-browser`、`check:campaign` |
| `integrate/06-assets` | 重生成 GLB/场景目录/证据 JSON，压 payload | `export:glb`、`validate:glb`、`check:payload` |
| `integrate/07-release` | 版本、CHANGELOG、文档、最终视觉回归 | `check:all` + 手动全流程 |

原则：**一个提交只解决一类问题**。章节状态机和 B4 不要放在同一个提交里，否则回滚时无法判断问题来源。

---

## 5. 分阶段执行

### 阶段 0：基线确认（0.5 天）

目标：确认“线上能跑、本地能对照”，不做功能合并。

- 在 `../hku-unified` 跑 `npm ci`、`npm run typecheck`、`npm run play`；
- 打开线上和本地，分别截同一组角度：标题/暂停、章节页、B4 键盘墙、草坪双信标、体育馆、片尾；
- 记录线上 9.2.3 的版本号、payload、首屏音频大小；
- 把本地截图放入 `evidence/dec13/`，不放进 `dist`。

基线不通过就不进入阶段 1。

### 阶段 1：基础设施与启动（0.5–1 天）

合并：

- `package.json`：线上脚本为超集，加入本地 `map`、`map:check`、`patterns`、`check:patterns`；
- `VERSION` / `src/version.ts`：目标 `10.0.0`；
- `vite.config.ts`：保留线上 `__BUILD_VERSION__` / `__BUILD_SHA__`；
- `index.html`：线上 PWA/图标/viewport + 本地 `#campus-boot` 启动层和失败 UI；
- `src/entry.ts`：线上 `?shell=1` / review 判断 + 本地 async 启动、失败提示、`?experience` 分支；
- `src/main.ts`：以线上 414 行版本为底，只移植本地 28 行增量（暂停渲染、`invalidate`、延迟纹理、`onRelease`/`sound`）。

不要：

- 不要把本地 `index.html` 整文件覆盖线上；
- 不要把本地 `main.ts` 整文件覆盖线上；
- 不要改存档键或 `schemaVersion`。

验收：

```bash
npm run typecheck
npm run build
npm run check:version
npm run check:opening
```

并手动确认：启动失败提示、`?shell=1`、`?experience=levels`、暂停页版本号。

### 阶段 2：章节页 / 暂停菜单 / 全屏（1 天）

合并：

- 本地 `src/levels/menu.ts` 的全屏品牌页视觉；
- 线上 `src/opening/chapterMenu.ts` 的 `entryHref()` 语义；
- 线上 `fullscreen.ts`、`touchControls.ts`、`pause-menu` 焦点管理；
- 章节页四张图、第一章 5 个节拍卡、底层 8 个检查点、`confirm()` 逻辑。

关键改造：**抽一个共享 URL builder**，不要在 `menu.ts` 里手写查询串。

```ts
// 目标语义，不是最终代码
function openingHref(opts: {
  checkpoint?: string;
  fresh?: boolean;
  search?: string;
}): string {
  const q = new URLSearchParams(opts.search ?? location.search);
  q.set('experience', 'opening');
  if (opts.checkpoint) q.set('checkpoint', opts.checkpoint);
  else q.delete('checkpoint');
  if (opts.fresh) q.set('fresh', '1');
  else q.delete('fresh');
  return `?${q.toString()}`;
}
```

验收：

- 四个章节入口都能进；
- 8 个检查点都能进（含 `b4-office` alias）；
- 带存档时点“新游戏”会确认；
- `shell/quality/intro` 不丢；
- 手机 44px 触控、安全区、全屏、暂停滚动锁定；
- `check:mobile`、`check:fullscreen`、`check:pause-menu`、`check:chapter-select`。

视觉验收必须用截图对比，不能只看 CSS 编译通过。

### 阶段 3：世界/性能/音频（0.5–1 天）

合并：

- `src/opening/atmosphere.ts`：线上 finale/prologue 氛围 + 本地灯光/性能；
- `src/opening/map.ts`、`gameShell.ts`、`ui.ts`、`agent.ts`：线上为底，移植本地 UI/地图/代理文案；
- `src/viewer/siteViewer.ts`：线上为底，移植暂停渲染/延迟纹理/invalidate；
- 本地新增 `pathLighting.ts`、`streets.ts`、`walkDetail.ts`、`auditorium.ts`、`photoDetails.ts`；
- `src/gameplay/audio.ts`、`storyAudio.ts`：线上 mixer 为底，移植本地 `acoustics.ts` 和脚步；
- 10 个 Kenney 脚步 ogg（约 176 KB）加入音频清单；
- `src/model/observedFeatureRooms.ts` **直接取线上**，丢弃本地那一行 emissive 修改。

验收：

- `check:opening`；
- `check:payload`（31 MB / 6 MB 门禁）；
- 暂停时 WebGL 不再满帧；
- 首次点击加载的音频不超 6 MB；
- 草坪/街景/鸟瞰各一张同角度截图。

### 阶段 4：B4 / B6（1 天）

这是最容易被“两套实现”污染的部分。

采用：

- 线上 `b4Chapter.ts` 的 52 键帽、打字/点击、状态机、房间；
- 本地 `keyboardSeat.ts`、`keyboardRecovery.ts`、`keyboardPanel.ts`、`keycapMotion.ts` 的物理拾取/台阶/座位/面板；
- 本地 8 枚金键帽字母 `VOCSILED` 作为生成顺序；
- 统一目标短语为线上 `ILOVECDS`（两者字母集合相同：I/L/O/V/E/C/D/S）；
- 只保留一个 `keyboard_solved` 事件；
- `B4_ENTRY` 采用线上 `[58, .02, 19.9]`，本地台阶/键盘墙按新房间重新对齐碰撞，不反向覆盖线上休息区布局；
- B6 采用线上 `b4Office.ts` / `lift.ts`，本地只接 recovery/提示。

删除/停用：

- 本地旧短语 `CDS1_KEYS`；
- 第二套“按键即完成”的状态机；
- 本地旧 `B4_ENTRY=[58,.02,18]`（如果与线上家具冲突）。

验收：

- `check:b4-office`；
- `check:b4-errand`；
- `check:campaign-b4`；
- `check:lift`；
- 手动：从门口进、上台阶、拾取 8 键、入座、打字/点击、接线、去 B6；
- 验证“只拾取不输入”和“只输入不拾取”都不会双重完成。

### 阶段 5：章节流程 / roll_call / 片尾（1–1.5 天）

按子提交拆开，不要一次改四个章节：

1. `state.ts` + `types.ts` + `host.ts` + `checkpoint.ts`：加入 `roll_call` / `send_clearance`，补兼容测试；
2. `sportsChapter.ts`：线上 crowd runout + 本地点名条件；`door_opened` 只发一次；
3. `endingChapter.ts`：线上 finale/crane + 本地报平安文案/credits/可访问性；`ENDING_ENTRY=send_clearance`；
4. `lawnChapter.ts`：线上为底，保留本地双信标/Guardian Link 展示；
5. `experience.ts`：只保留一个 campaign host，一个 stage 来源。

目标流程细节：

```text
sports: 玩家开门
  → crowd runout
  → 所有学生 outside === CROWD.count 且不再 moving（或 30s cap）
  → emit door_opened
  → stage = roll_call

roll_call:
  → HUD: "X / N guests safe · Confirm with F"
  → 玩家按 F
  → 仅当未暂停、输入启用、所有人已出门
  → emit send_clearance
  → stage = ending

ending:
  → 四塔 finale
  → crane / 制作名单
  → stage = done
```

验收：

- `check:campaign`；
- `check:campaign-playthrough`；
- `check:campaign-browser`；
- `check:campaign-walk`；
- `check:campaign-sports`；
- 手动完整走一遍，并测“回检查点”；
- 9.0.0 和 9.2.3 的存档 fixture 都能读；
- 片尾后“再玩一次”保留查询参数。

### 阶段 6：资产与生成物（0.5 天）

不要手工合并：

- `assets/*.glb`；
- `src/scene/catalog.json`；
- `evidence/opening-implementation/routes.json`；
- `evidence/opening-implementation/scene-id-migration.json`；
- `evidence/glass/geometry-material-checks.json`。

做法：

```bash
npm run scene:catalog
npm run export:glb
npm run validate:glb
npm run check:payload
```

原则：

- 从合并后的源码重生成；
- 旧 GLB 不直接覆盖新 GLB；
- 生成物提交前先看 diff，确认不是时间戳/顺序噪声；
- 25 MB 的 Opening GLB 必须过 Draco/WebP 和 payload 门禁；
- 351 MB evidence 不进入 `dist`，也不整体提交；
- `presentation/*.pdf` 走 Release/LFS/外部归档，需用户确认。

### 阶段 7：发布（0.5 天）

- 更新 `VERSION`、`package.json`、`CHANGELOG.md`；
- 版本统一为 `10.0.0`，`BUILD_LABEL` 可写 `Unified Edition`；
- 开 PR 到 `main`，CI 必须全绿；
- 合并后由 `.github/workflows/deploy-pages.yml` 自动发布；
- 打 tag `v10.0.0`；
- 发布后做线上 smoke test：标题、版本、章节页、B4、存档、手机、音频、404。

---

## 6. 30 个冲突的逐项处置

| # | 文件 | 处置 |
|---|---|---|
| 1 | `index.html` | 手工合并：线上 PWA/图标/viewport + 本地 `#campus-boot` 启动层；标题统一 `HKU: Barrier 2030`；theme-color 跟随最终视觉 |
| 2 | `package.json` | 线上脚本为超集，加入本地 `map`/`patterns` 系列；版本 `10.0.0`；不要降级依赖 |
| 3 | `content/opening/en.ts` | 按 key 合并，不整文件替换；线上 prologue/章节文案优先，本地 roll_call/片尾文案保留；人工读一遍语气 |
| 4 | `src/main.ts` | 线上 414 行为底，只移植本地 28 行增量；不要保留本地旧 boot/HTML 逻辑 |
| 5 | `src/levels/menu.ts` | 本地视觉为底，URL/存档/章节语义改用线上 `entryHref`；不要手写查询串 |
| 6 | `src/opening/opening.css` | 手工合并设计 token；线上移动端/全屏规则优先；逐屏截图，不做“谁文件新用谁” |
| 7 | `src/opening/experience.ts` | 线上为底，移植本地 route/guide/evacuated/roll_call prompt；只保留一个 campaign host |
| 8 | `src/opening/gameShell.ts` | 线上为底，移植本地章节链接/壳层文案；验证全屏退出后的状态 |
| 9 | `src/opening/ui.ts` | 线上为底，移植本地 HUD/提示；保留线上移动端 44px |
| 10 | `src/opening/map.ts` | 线上为底，移植本地地图展示/路线；不要复制旧坐标表 |
| 11 | `src/opening/agent.ts` | 线上为底，移植本地代理文案/地图挂钩；保留 `LOCAL_TOOLS` gate |
| 12 | `src/opening/atmosphere.ts` | 线上 finale/prologue 为底，移植本地灯光/性能；不要形成两套氛围循环 |
| 13 | `src/exploration/controller.ts` | 线上为底，只移植本地性能/暂停钩子；不要回退线上移动控制 |
| 14 | `src/viewer/siteViewer.ts` | 线上为底，移植本地暂停渲染/invalidate/延迟纹理；验证首屏不白屏 |
| 15 | `src/model/observedFeatureRooms.ts` | **直接取线上**；本地一行 emissive 修改丢弃 |
| 16 | `src/campaign/b4Chapter.ts` | 线上 52 键帽/状态机为底，叠加本地台阶/座位/恢复/面板；统一 `ILOVECDS` |
| 17 | `src/campaign/lawnChapter.ts` | 线上为底，保留本地双信标/Guardian Link 展示；不改线上交互规则 |
| 18 | `src/campaign/sportsChapter.ts` | 线上 crowd runout 为底，加入本地 roll_call 条件；`door_opened` 只发一次 |
| 19 | `src/campaign/endingChapter.ts` | 线上 finale/crane 为底，加入本地 `send_clearance`/credits/可访问性；保留 `playAgainUrl` |
| 20 | `src/gameplay/audio.ts` | 线上 mixer 为底，移植本地声学/脚步；保留线上音频清单和 6 MB 首响 |
| 21 | `src/gameplay/storyAudio.ts` | 线上为底，移植本地 roll_call/hope 音乐；不要重复加载同一音频 |
| 22 | `src/gameplay/sportsDoorCore.ts` | 线上为底，保留本地 `nearSportsLock`（如果 sportsChapter 仍使用）；避免重复碰撞体 |
| 23 | `scripts/check-campaign-b4.ts` | 线上测试为底，加入本地物理键帽/座位断言；不能减少线上覆盖 |
| 24 | `scripts/check-campaign-sports.ts` | 线上为底，更新 `sports → roll_call → send_clearance → ending` 断言 |
| 25 | `scripts/check-campaign-walk.ts` | 线上为底，加入 roll_call 检查点/回退断言 |
| 26 | `scripts/check-chapter-select.ts` | 线上为底，加入本地章节页/检查点/URL 参数断言 |
| 27 | `scripts/check-story-audio.ts` | 线上为底，加入本地音频/roll_call 断言；保留 payload 检查 |
| 28 | `evidence/glass/geometry-material-checks.json` | 重生成，不手工合并 |
| 29 | `evidence/opening-implementation/routes.json` | 重生成，不手工合并 |
| 30 | `evidence/opening-implementation/scene-id-migration.json` | 重生成，不手工合并 |

### 6.1 自动合并但必须审查的 13 个文件

用下面的命令拿到准确清单，不要凭记忆：

```bash
git diff --name-only HEAD...origin/main > /tmp/remote-files.txt
git diff --name-only > /tmp/local-files.txt
comm -12 <(sort /tmp/remote-files.txt) <(sort /tmp/local-files.txt) \
  > /tmp/overlap.txt
# /tmp/conflicts.txt = 第 1.4 节 30 个文件名，一行一个
sort -o /tmp/conflicts.txt /tmp/conflicts.txt
comm -23 <(sort /tmp/overlap.txt) <(sort /tmp/conflicts.txt) \
  > /tmp/auto-merged-overlap.txt
```

重点看：

- `src/campaign/state.ts`
- `src/campaign/types.ts`
- `src/campaign/host.ts`
- `src/campaign/checkpoint.ts`
- `src/opening/contracts.ts`
- `src/opening/persistence.ts`
- `src/opening/spatialLayout.ts`
- `src/exploration/navigation.ts`
- `src/gameplay/worldThreat.ts`

其中 `checkpoint.ts` 特别危险：本地 `campaignRespawn()` 与线上 `checkpointForStage()`/`normaliseChapter1World()` 落在不同区域，Git 会认为自动合并成功，但 `roll_call → ending` 的语义仍可能错。

---

## 7. 关键代码合并策略

### 7.1 状态机

先改 `state.ts`/`types.ts`，再改章节，最后改测试。不要先改 UI。

```ts
// 目标：线上阶段并集 + roll_call
export type CampaignStage =
  | 'b4_enter' | 'b4_keyboard' | 'b4_flip' | 'b4_breaker' | 'b4_connect'
  | 'to_lawn' | 'lawn' | 'to_sports' | 'sports'
  | 'roll_call' | 'ending' | 'done';
```

必须只有一个 transition 表。不要在 `sportsChapter` 和 `endingChapter` 各写一份“门开了”判断。

### 7.2 B4

```text
线上：52 键帽 + 打字/点击 + B4 房间 + B6 电梯
本地：8 金键帽 + 台阶 + 座位 + 恢复面板 + 键盘墙观察
统一：ILOVECDS；8 个字母从 VOCSILED 的生成顺序中拾取
```

具体：

- 拾取金键帽 → 填入 52 键帽中对应字母槽；
- 点击/打字 → 也写入同一状态；
- 完成条件只有一个：`phrase === 'ILOVECDS'`；
- 触发一次 `keyboard_solved`，不要既发 `keyboard_solved` 又发 `b4_phrase_complete`；
- `B4_ENTRY` 用线上 `[58, .02, 19.9]`；
- 本地台阶/座位/面板的碰撞体按线上房间重新摆，不能挡住线上 lounge 家具。

### 7.3 片尾

```ts
// 目标
const ENDING_ENTRY = { event: 'send_clearance' } as const;
```

保留线上：

- `createFinaleLightShow`；
- 58 m crane；
- `ENDING_SECONDS`、`CARD_WAIT_CAP_SECONDS`、`ENDING_CLEAR_AT`；
- `playAgainUrl(search)`；
- `BUILD_STAMP`。

叠加本地：

- `X / N SAFE`；
- 晚餐协调人引语；
- `#ending-chapters` 聚焦；
- `max-height: 100dvh` 可滚动；
- `onRelease()`。

### 7.4 URL builder

不要在两个菜单里各写一份。抽出 `openingHref()`，并给它写测试：

- 保留 `shell/quality/intro`；
- 新游戏带 `fresh=1`；
- 继续不带 `fresh`；
- 检查点只保留一个 `checkpoint`；
- `b4-office` / `b4_office` 归一化。

### 7.5 存档

- 不改 `hku.campaign.v1`；
- 不改 `schemaVersion: 1`；
- `CAMPAIGN_STAGES` 接受两边并集；
- `checkpointForStage`/`campaignRespawn` 对 `roll_call` 有明确行为；
- 旧 9.2.3 存档读到 `sports` 时不能误判为“已经点名”；
- 旧 9.0.0 存档读到 `roll_call` 时不能崩；
- 加 `check:campaign-compat` 或并入现有 `check:campaign`。

### 7.6 资产

- 不手工合并任何 GLB/JSON 生成物；
- 从源码重生成；
- `src/levels/*.jpg`、`src/campaign/*.jpg` 是新视觉源，保留；
- 10 个 Kenney 脚步 ogg 保留，确认 CC0 attribution（如需要）；
- `presentation/`、`evidence/` 不进 `dist`；
- 首屏音频和 31 MB payload 是硬门禁，任何新图/新音频都要先算体积。

---

## 8. 验证矩阵

### 8.1 自动

| 阶段 | 命令 | 通过标准 |
|---|---|---|
| 安装 | `npm ci` | 无 lockfile 漂移 |
| 类型 | `npm run typecheck` | 0 error |
| 构建 | `npm run build` | dist 生成 |
| 全量 | `npm run check:all` | 线上全部检查通过 |
| 版本 | `npm run check:version` | package/VERSION/pause/credits/window 一致 |
| 包体 | `npm run check:payload` | dist ≤31 MB，首响 ≤6 MB，无大 WAV |
| 移动 | `npm run check:mobile` | 44px/安全区/触控 |
| 全屏 | `npm run check:fullscreen` | 进入/退出/暂停恢复 |
| 暂停 | `npm run check:pause-menu` | 焦点/滚动/章节入口 |
| 序章 | `npm run check:prologue-browser` | 浏览器端序章 |
| 手机 | `npm run check:opening-phone` | 竖屏/横屏/触摸 |
| 章节 | `npm run check:chapter-select` | 四章/检查点/URL |
| B4 | `npm run check:b4-office`、`check:b4-errand`、`check:campaign-b4` | 键盘墙/座位/接线 |
| B6 | `npm run check:lift` | 电梯/五楼办公室 |
| 流程 | `npm run check:campaign-playthrough`、`check:campaign-browser` | 完整状态机 |
| 存档 | 新增 `check:campaign-compat` | 9.0/9.2.3 fixture 可读 |

### 8.2 手动

必须实际玩，不只看测试：

1. 新游戏：标题 → prologue → 广场 → B5 → B4；
2. B4：拾取 8 键 → 入座 → 打字/点击 → 接线 → B6；
3. B6：电梯 → 五楼办公室 → 返回；
4. 草坪：双信标 → Guardian Link；
5. 体育馆：开门 → crowd runout → roll_call；
6. 按 F 报平安 → 四塔 finale → 片尾；
7. 回检查点：`b4-inside`、`b4-office`、`lawn`、`sports`、`roll_call`、`ending`；
8. 四个章节入口分别进一次；
9. 手机竖屏/横屏、全屏、暂停、继续；
10. 刷新后自动恢复存档；新游戏确认对话框。

### 8.3 视觉

- 标题/暂停；
- 章节页；
- 鸟瞰/街景/草坪；
- B4 键盘墙/座位/键帽；
- 体育馆 crowd；
- 片尾四塔/crane；
- 与线上 9.2.3 同角度对比，确认没有“旧版回退”。

### 8.4 发布前

```bash
npm ci
npm run typecheck
npm run build
npm run check:all
npm run check:payload
npm run check:version
```

再跑一次 `npm run play` 完整手动流程。任何一项失败都不合并。

---

## 9. 发布与回滚

### 发布

1. `release/unified-10` 开 PR 到 `main`；
2. PR 描述附：合并批次、截图、payload 数字、已知取舍；
3. CI 全绿后 squash/merge（二选一，团队约定）；
4. 更新 `VERSION=10.0.0`、`package.json`、`CHANGELOG.md`；
5. 打 tag `v10.0.0`；
6. 等待 Pages workflow 完成；
7. 线上 smoke test：
   - 标题和版本；
   - 章节页/检查点；
   - B4/B6；
   - 手机/全屏；
   - 刷新恢复存档；
   - 片尾；
   - 404/资源加载。

### 回滚

优先级从高到低：

1. **GitHub Pages 重新部署上一版 artifact**（最快，不改代码）；
2. `git revert -m 1 <merge-commit>`，再走一次 Pages；
3. 如果只是单个批次坏了，revert 对应 `integrate/*` 提交，不要整包回滚；
4. 不回滚玩家存档；存档键和 schema 保持兼容。

保留：

- `release/unified-10` 分支；
- `v10.0.0` tag；
- 上一版 `v9.2.3` 的 deployment/commit；
- 本地 snapshot 分支。

---

## 10. 风险清单

| 风险 | 概率 | 影响 | 缓解 |
|---|---|---|---|
| 30 个冲突手工解错 | 高 | 高 | 不从冲突表直接开工；按批次移植，每批验收 |
| `roll_call` 与 ending 双触发 | 中 | 高 | 单一状态机；事件只发一次；测试覆盖 |
| 回检查点跳过报平安 | 高 | 中 | 新增 `roll_call` 检查点或保持 stage |
| B4 两套谜题并存 | 高 | 高 | 线上 52 键帽为唯一状态，本地只做输入层 |
| 移动端/全屏 CSS 回退 | 中 | 高 | 线上规则优先；真机/模拟器截图 |
| payload 超 31 MB | 中 | 高 | 重生成资产；Draco/WebP；`check:payload` 前置 |
| 旧存档读不出 | 中 | 高 | 不改键/schema；兼容 fixture |
| 未跟踪文件丢失 | 中 | 高 | 先 snapshot + 完整副本；不靠 stash |
| 生成物手工合并 | 中 | 中 | 一律重生成；看 diff |
| 线上在合并期间继续前进 | 中 | 中 | 固定 `24777e8`；结束时 merge main 再验 |
| 版本号/构建戳不一致 | 低 | 中 | `check:version`；发布前跑 |
| 证据/演示误入部署 | 中 | 中 | 明确排除 `evidence/`、`presentation/`、`素材库/` |

额外安全约束：

- 保留 `LOCAL_TOOLS` gate，不因为合并放开任意 JS/文件写入；
- 不改变 `/act` 物理约束、epoch/超时/去重/人工接管；
- 不改变 Origin/Host 校验和 127.0.0.1 监听；
- 不在仓库提交密钥。

---

## 11. 交给 Codex 的待决问题

1. **roll_call 检查点**：新增第 6 个检查点，还是允许“回检查点直接到 ending”？推荐新增，至少保持 `stage='roll_call'`。
2. **B4 物理键帽**：8 枚金键帽 + 52 键帽是否都保留？推荐保留，但只保留一个完成事件。
3. **章节页/暂停菜单**：两套 UI 还是一套组件？推荐两套视觉、共用一个 URL builder。
4. **大文件**：`presentation/` 25.7 MB、`evidence/` 351 MB 放主仓、LFS 还是 Release？推荐 Release/外部归档，主仓只留文本和小图。
5. **版本号**：`10.0.0` 还是 `9.3.0`？推荐 `10.0.0`，因为这是两条产品线的统一版，不是 9.2.3 的补丁。
6. **旧短语**：`CDS1_KEYS` 是否彻底删除？推荐删除，只保留 `ILOVECDS`；如果旧截图/文档需要，保留在注释/迁移说明里。

---

## 12. 执行清单

- [ ] 备份：`tmutil localsnapshot` + 完整副本（含 untracked/evidence）
- [ ] 建 `wip/local-9.0-2026-12-13` 快照分支
- [ ] 建 `release/unified-10` worktree（从 `origin/main`）
- [ ] 基线：`npm ci`、`typecheck`、`play`
- [ ] 阶段 1：基础设施/启动
- [ ] 阶段 2：章节页/暂停/全屏
- [ ] 阶段 3：世界/性能/音频
- [ ] 阶段 4：B4/B6
- [ ] 阶段 5：roll_call/sports/ending/存档
- [ ] 阶段 6：重生成资产/证据
- [ ] 阶段 7：版本/CHANGELOG/PR
- [ ] `check:all` + 手动全流程 + 线上 smoke
- [ ] 打 tag `v10.0.0`
- [ ] 保留回滚 artifact

---

## 附录 A：诊断命令

```bash
# 当前基线
git rev-parse --short=12 HEAD
git rev-parse --short=12 origin/main
git rev-list --left-right --count HEAD...origin/main

# 重叠文件
git diff --name-only HEAD...origin/main | sort > /tmp/remote-files.txt
git diff --name-only | sort > /tmp/local-files.txt
comm -12 /tmp/remote-files.txt /tmp/local-files.txt

# 诊断性 merge（不要在产品分支上执行）
git stash create
git merge-tree --write-tree --messages origin/main <snapshot-sha> \
  | sed -n '1,160p'

# 确认未跟踪路径在线上不存在（无 add/add）
git ls-tree -r --name-only origin/main > /tmp/remote-tree.txt
git ls-files --others --exclude-standard | while read -r f; do
  grep -Fxq "$f" /tmp/remote-tree.txt && echo "COLLISION: $f"
done
```

## 附录 B：本地对照材料

- `/tmp/hku-live-title.png`：线上 9.2.3 标题/暂停页；
- `evidence/dec13/levels-continue.jpg`：本地全屏章节页；
- `evidence/dec13/recovery.jpg`：本地 B4 键盘墙/三级台阶；
- `evidence/dec13/lion-feed.jpg`：本地草坪双信标/Guardian Link；
- `UPDATE-2026-12-12.md`、`UPDATE-2026-12-13.md`：此前两轮合并建议，可作为背景，不作为当前基线；
- `docs/AI-START.md`、`.claude/skills/hku-shanghai-campus/SKILL.md`：工程约定和路由表。

## 附录 C：本方案的边界

- 本文是**实施方案**，没有执行提交、push、部署、分支创建或文件删除；
- 文中版本号、文件路径、冲突数量来自 2026-12-13 的本地/线上状态；
- 线上如果在本方案执行前继续更新，集成分支应 merge 最新 `main` 后重跑全部门禁；
- 任何“看起来能编译”的合并都不等于“能玩”，最终以完整手动流程和线上 smoke 为准。
