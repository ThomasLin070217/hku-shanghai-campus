# 让 Agent 试玩 BARRIER 2030

给同机 Agent 复制这一段即可。

> 读取 http://127.0.0.1:8788/playtest 。如果没启动，请在仓库根目录运行 npm run play。先检查状态，等待我在游戏内开启 AI control。用 npm run agent:playtest -- --wait 从当前存档跑到结局，或按返回的接口说明探索其他路线。遇到卡住、错误交互、掉帧或剧情跳错，请附关卡、最近操作、预期与实际、位置、帧号和证据。不要重置存档，不要自动开启控制或抢占其他客户端。结束时释放控制权。

## 首次使用

1. 用安装好依赖的仓库运行 `npm run play`。另开一个浏览器配置或无痕窗口访问[主战役](http://127.0.0.1:5184/?experience=opening)。**试玩会推进该窗口的自动存档**。要保留测试记录，请用独立的持久浏览器配置。
2. 在暂停页展开 **Restart / AI control**，本人点击 **Enable AI control**。试玩期间让游戏保持前台。切走窗口或按移动键会停止 AI。可以先执行 `npm run agent:playtest -- --wait`，随后在两分钟内回到游戏窗口点按钮。等待仅限首次授权，接管后不会自动重试。
3. 在同机项目根目录执行 `npm run --silent agent:playtest`。已授权时会提交操作。只查看请加 `-- --inspect` 或用 `npm run agent -- playtest`。未授权会返回状态后退出，授权后再次执行即可。
4. 无浏览器、无需授权的回归测试用 `npm run check:playtest`。它使用隔离的内存存档，从 B4 到结局，不连接个人游戏。

接口只监听本机，外部云端 Agent 不能直连你的 127.0.0.1。另一台电脑需要自己的项目副本、浏览器和本地服务。GitHub Pages 公开试玩包没有启用控制桥。

## 让 Agent 自由探索

HTTP 入口为 `GET /playtest`，对应 MCP 工具 `campus_playtest`。用本机 HTTP 客户端读取，不依赖跨域网页。游戏尚未连接时也会给出操作指南。状态包括 `waiting_for_game`、`wrong_experience`、`needs_user`、`available`、`controlled`、`finished`。只在 `available` 时请求控制。所有 POST 请求使用 JSON。

- 用唯一的 `agentId` 请求 `POST /acquireControl`。只使用此次返回的 `controlEpoch`。如果控制权丢失，立即停止。
- 每步重新读 `mission`。坐标以米为单位，目标为 [x,y,z]，路线拐点为 [x,z]。向 `POST /act` 传入唯一 `commandId`、`controlEpoch`、`durationMs` 以及一个 `directive` 或 `interact`。重试同一条指令时复用 ID。移动、视角和交互都走游戏的角色与碰撞规则。
- 用 `GET /commands/{commandId}` 看执行结果。受理成功只代表已排队。检查 `operation.ok`、`status`、`reason` 和 `collisionIds`。查看完整操作格式用 `GET /capabilities`。
- 一般交互使用 `mission.interactions` 中的 ID。B4 走到 `mechanic.stand`，先归还金色椅，再启动 CPU、拉闸、连接 MacBook。狮子关用 `turn_0` 至 `turn_8` 顺时针旋转可见电路，`send_link` 接通信标，预警时 `redirect`。两路断开后站进环内，发持续 1000 毫秒的 `hold_ring`，每 500 毫秒续按一次直到关停。体育馆走近并面向 `mechanic.door`，把根据题面求得的数字接在 `mechanic.puzzle.prefix` 后提交。
- 排查问题用 `GET /observe`、`GET /events?afterSeq=N` 和 `POST /screenshot`（请求体为 `{}`）。暂停或空闲时，渲染计数保留最近一次画面，帧率 0 表示暂时缺少连续帧样本。截图只在客户端请求时生成。
- 结束或失败时在 finally 中向 `POST /releaseControl` 传入所获 `controlEpoch`。需要先停止运动可以调用 `POST /stop`。人工接管使旧 epoch 失效。

## 报告和局限

客户端按行输出 JSON。每次换关打印 `stage`。检测到指令阻塞、操作失败、连续 45 秒无进展或超过 15 分钟运行上限时输出 `finding`，包含最近 16 条操作、最后状态和事件。退出码 0 表示完成或只读检查成功，1 表示需排查，2 表示缺少连接或授权。用 `npm run --silent agent:playtest > playtest.jsonl` 可自行留档，分享前先检查记录。

自动流程走当前任务和关卡逻辑，解谜操作直接使用游戏规则。它不会代替对界面点击、字幕、镜头、声音或美术的人工验收。发现问题时请标明测试环境和实际复现步骤。没有帧率目标的单次采样不能作为性能通过的结论。
