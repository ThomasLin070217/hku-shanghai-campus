# HKU: Barrier 2030

> The game name, ruled by the owner on 2026-11-24: **HKU: Barrier 2030**. It replaces the earlier
> “HKU Shanghai at War — BARRIER 2030”, which split the name into a title and a subtitle. The title
> card, credits, menu, pause card, ending and submission all read the single name.

## 张江基地写实场景

[开始游戏](https://thomaslin070217.github.io/hku-shanghai-campus/) · [南草坪与狮子](https://thomaslin070217.github.io/hku-shanghai-campus/?experience=lion-boss)

影片中的七栋建筑、草坪、植物、外墙细节和周边街区已接入游戏。校园道路和建筑维持原有场景编号。大学雅堂沿用剧情的四排拱顶和通行区域，按桌椅位置重新布置影片里的吊灯、桌灯和花艺。周边楼宇与交通作为远景，玩家的探索边界未扩大。位置、标高和植被为参照照片所作的估计。

- [校园模型](src/model/buildSite.ts)负责场景几何。[街区、天空和日夜](src/viewer/filmLandscape.ts)只参与实时显示。原游戏的角色、任务、解谜与存档仍使用同一套逻辑。
- [草坪标高](src/model/lawnDatum.ts)统一草坪、石边、踏步、HKU 字母、狮子及行走支撑。两侧加了一道低石阶，让角色保持原有跨步高度就能走上草坪。
- [雅堂](src/film/dining.ts)沿用剧情交互和倒椅动画。灯光随剧情切换。低画质模式减少草叶和远处树冠的细节。
- `node scripts/pack-sky.mjs` 将随仓库提供的全景 HDR 处理成游戏光照数据。几何变动后运行 `npm run scene:catalog`、`npm run scene:opening`、`npm run export:glb` 和 `npm run validate:glb`。两套 GLB 使用校园本地坐标，街区与动态反射在浏览器中绘制。

## 早期巡检试玩（v9）

**[打开校园试玩](https://thomaslin070217.github.io/hku-shanghai-campus/)**，可用电脑浏览器直接选择校园开场、体育馆营救、草坪狮子 L001 或校园巡检。帧率偏低时可在选关页勾选「低画质模式」。

本地运行 `npm run play` 后，访问 `/?experience=levels` 选关。公开试玩使用 `npm run build:playtest` 生成的 `dist-playtest/`。MacBook 已改成 macOS 桌面 + Harness 风格本地 AI：菜单栏、Finder、Dock、Preview、Maps、Terminal，支持语音输入/朗读；草坪战斗中不再有技能工作台。

**L001 狮子模型更新：** 依据新增正面、侧面和背面照片重建坐姿狮子，补齐后鬃、青绿袍摆、白袖口、爪面标记与尾巴。模型本体暂定 6.5 m，尺寸为游戏比例估算。模型与碰撞使用同一尺度。

**场景编号与 AI 接手：** 右上角“场景编号”可搜索、点选细部、定位和复制修改任务。楼栋 B01–B07、道路 R001…、学院牌 S001。团队及 Agent 先读 [AI 最短接手指南](docs/AI-START.md)，工程约定见 [AGENTS.md](AGENTS.md)。支持离线源码索引、HTTP 与 MCP。

**LLM 端点（2026-11-21）：** `npm run llm` 支持 DeepSeek 平台（`DEEPSEEK_API_KEY`，游戏里 MacBook 助手「岚 LAN」的默认模型 `deepseek-flash`）、Gemini 直连（`GEMINI_API_KEY`）与 LiteLLM 代理，可用 `--provider` 或 `LLM_PROVIDER` 选择；密钥只存本地 `.env`，不提交、不回显。大陆/香港出口会被 Google 判定为不支持（密钥本身有效）；设 `LLM_PROXY` 复用本机代理（出口在支持区域）即可直连，`npm run llm -- --ping` 已验证；DeepSeek 可直连，不需要代理。`npm run play` 还会启动本机 LLM 桥（`127.0.0.1:8790`），让游戏里的 MacBook AI 使用同一份 `.env`，密钥不进入浏览器；助手的人设与离线话术在 `src/opening/persona.ts`。说明见 [LLM 端点](docs/LLM-ENDPOINT.md)，MacBook 交互见 [MacBook 与 Harness](docs/MACBOOK-UI.md)，离线校验 `npm run check:llm` 与 `npm run check:opening-assistant`。

**NPC 英文配音（2026-11-21）：** 第一幕 Building 5 的 Staff 已使用 DaVinci AI / ElevenLabs TTS V3 生成英文配音；本轮只用账号免费的 1 次 Audio 额度，没有付费、升级或声音克隆。声音、字幕、接受回应和“回来问电脑”的重复句已接入固定剧情。玩家接受句同时从旧的 macOS Samantha 换成本地 Piper 神经声线（Ryan），因为 DaVinci Audio 免费额度已用尽；它不是 DaVinci 结果，报告中已明确区分。平台额度、生成记录、台词对照、Five Voice Profile 和未完成的 Michael / Ruibang / Lam 计划见 [配音报告](docs/voice/DAVINCI-VOICE-REPORT.md) · [Voice Profiles](docs/voice/PROFILES.md) · [台词对照](docs/voice/STAFF-DIALOGUE-DIFF.md)。

**11 月 16 日照片更新：** 学院石牌夜间侧灯、CDS-1 正门错排地灯与门厅细节已更新。室内预览补了键盘墙前的弧形沙发、进门走廊和环形屏公共区。[照片与建模说明](references/campus-media/UPDATE-20261116.md)。

**校园实拍素材库：** [原片、原图和关键帧索引](references/campus-media/index.html) · [下一轮补拍清单](references/campus-media/CAPTURE.md)。

**室内实拍补充（2026-11-16）：** “实录室内”新增键盘墙休闲区和 HKU 翻板墙走廊，可旋转、看正面、导出 GLB。两处楼栋和楼层待确认。[取景与建模依据](docs/NOV14-VIDEO-UPDATE.md#11-月-15-日新素材键盘墙与翻板墙)。

**三段实录补充（2026-11-15）：** 缩小草坪 HKU、补地灯和外围低绿篱、修正圆孔连廊位置与顶板、灯带昼夜分离。[素材与保留的原声](references/video-followup/index.html) · [修改前后](evidence/video-followup/index.html) · [依据及待确认项](references/video-followup/REPORT.md)。

**最近修复（2026-11-14）：** 学院石牌新增黑色三维字并修复贴图空白；修整道路与步道重叠、入口铺装及地面碰撞。包含近期 WorkBuddy 反馈复核、界面与音频恢复、存档和资源生命周期修复。详见 [石牌与道路修复](docs/SIGN-ROADS-FIX.md)、[评审逐项处理](docs/WORKBUDDY-REVIEW.md)、[后续修复及验证](docs/REMAINING-FIXES.md)。

**最新：11 月 14 日实录更新。** 双弧形下沉楼梯、北侧绿地、教学楼—5号楼连接体、连续绿篱与实拍石牌；按新视频目测将狮子本体暂定为 4.8 m。新增门厅及 13 层公共区的独立参考模型。查看 [修改说明](docs/NOV14-VIDEO-UPDATE.md)、[前后对照与实际通行录像](evidence/nov14-video/index.html)。室内预览 <http://127.0.0.1:5184/interiors.html>，校园关闭门碰撞保留。

**2026-11-14 体验修复：** 稳定头部与距离驱动步态、真实脚步采样/单实例环境音、分层绿化、狮子等比例暂定尺度。查看 [修复说明](docs/EXPERIENCE-FIX.md) 与 [带声录屏及前后对比](evidence/experience-fix/index.html)。该轮狮子为 5.8 米估算（已被下述新视频更新为 4.8 米）；音色主观试听尚未验证。

```sh
npm ci
npm run play
```

打开 **http://127.0.0.1:5184/**；人物预览 **http://127.0.0.1:5184/characters.html**。AI 服务端口为 **8788**，避免占用旧工程端口。

先前的 Atlas 室内重建小样也已保留：开发服务打开 `http://127.0.0.1:5184/ai-study.html`；需打包参考页时执行 `npm run build:review`。日常运行包不包含这份大型研究素材。

本目录从原有 `2026-11-12/codex-hku-shanghai-campus-hku-shanghai/outputs/hku-shanghai-campus` 工程复制并继续开发；旧工程未改动。

本轮可完整试玩：走访三个室外地标 → F 收集记录 → 1 装备 MacBook → C 打开任务页同步。加入统一交互、小地图、电脑地图/任务/线索、存档、声音与舒适度设置；保留既有角色、27+9 背包、跑跳、视角、卫星尺度及玻璃碰撞。

- [试玩与配置、存档、设置说明](docs/DIGITAL-SURVEY-V9.md)
- [实际操作及验证边界](docs/VALIDATION-V9.md)
- [本轮截图与完整任务操作记录](evidence/v9/index.html)
- 历史交付包：`HKU-Shanghai-v9-source.zip`（本轮修复前的归档；当前修复请使用本目录源码）。

浏览器完整操作用时约 **4 分 24 秒**，包含截图、界面阅读与工具衔接；纯步行路线约 103 秒。还需首次进入的同学确认独立游玩时间。

**E 背包；1–9 / 滚轮装备；F 收集/查看；C 电脑；V 视角；[ ] 镜头距离；WASD / Shift / Space 跑跳。关闭背包后点击进入探索恢复控制。**

- [角色与物品扩展说明](docs/CHARACTERS-AND-ITEMS-V8.md)
- [许可证与实际资产使用](docs/ASSET-LICENSES-V8.md)
- [视频时间戳修改清单与尺寸边界](references/nov13/CORRECTIONS.md)
- [v8 人物/装备历史验收](evidence/v8/index.html)

`npm run check:all` 验证；`npm run export:glb` 导出校准后的校园及单栋 GLB，`npm run export:v8` 导出人物与道具。

**卫星测距校准（2026-11-14）：** 高德原生测距得到 CDS-1 约60×45 m，保留模型59.7×45 m；北侧东西楼中心距104→116 m，两列各外移6 m，环境及碰撞同步。没有整体缩放；高度、地下深度和未测边界仍暂定。无需团队为此专程现场量楼宽。

- [原始测距与前后对照](references/scale-calibration/index.html) · [方法、误差与修改依据](references/scale-calibration/REPORT.md)
- 参数集中在 `src/model/scaleCalibration.ts`，`observe.world.scaleCalibration` 与导出元数据同步说明证据边界。
- 旧 DELIVERY-V8.json/压缩包是修改前快照；当前源码见 DELIVERY-V9.json；DELIVERY-SCALE.json 保留测距阶段记录。

**玻璃还原（2026-11-14 · glass1）：** 入口、首层幕墙、深色上层玻璃和连廊玻璃护栏分离建模；金属框及层间背板保持不透明，窗后增加封闭的简化纵深。门和玻璃仍阻挡角色。光学参数为依据照片调出的游戏表现，不是测量值。

- [实景—修改前—修改后（7 组）](references/glass/index.html) · [逐项依据及局限](references/glass/REPORT.md)
- [行走操作记录](evidence/glass/walking-checks.json) · [入口行走录像](evidence/glass/glass-entry-walk.webm)
- 参数：`src/model/glazing.ts`；校验：`npm run check:glass`；当前玻璃交付清单：`DELIVERY-GLASS.json`。之前的 DELIVERY-SCALE.json 保留为测距修改时的历史记录。

---

以下是历史版本说明，旧端口和旧按键以本文顶部 v9 为准。


旧版端口、按键和物资示例见 [历史说明](docs/HISTORY-PRE-V9.md)，当前操作以上文为准。

## Workbuddy 复核更新

`npm run play` 启动 http://127.0.0.1:5184，AI 服务为 8788。C 键自动取出电脑；工具入口位于右上「校园工具」。审计与验证见 `docs/WORKBUDDY-REVIEW.md`。

`npm run build` 生成运行版（不复制私有录像、研究和证据）；`npm run build:review` 生成仅供团队本机查看的完整证据版，包含开发检查接口。请勿把证据版直接公开发布。

### 最终评审补修（2026-11-14）

通过 `npm run play` 在 HTTP 页面运行，不要直接双击 `dist/index.html`。设置页可分别试听环境音、脚步和提示音；总静音对试听同样生效。声音失败可点“重试声音”。一个窗口接管存档后，其他窗口会暂停；再次操作会接续最新进度。

详见 [最终报告复核](docs/WORKBUDDY-FINAL-REVIEW.md)，原逐条审核保留在 [第一轮复核](docs/WORKBUDDY-REVIEW.md)。

### 剩余项收尾

招牌照片独立无损加载，主程序约139kB；参数导入加固与WebGL反射恢复已完成。完整结果、测试与仍待验收项见 [剩余问题与收尾](docs/REMAINING-FIXES.md)。

**最新代码卫生复核：** [逐项结论与验证](docs/REVIEW-FOLLOWUP-NOV14.md)。`npm test` 执行当前完整回归；CI 模板在 `docs/ci/campus-check.yml`；当前 GitHub 凭据缺少 workflow 权限，尚未启用自动运行。旧 v6 物资练习与重复 viewer 已移出当前代码，历史仍可在 Git 查询。
