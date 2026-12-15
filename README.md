# FlyKing Pro v2.0.1 · 超级果蝇电玩高手 🪰⚡

> **像打游戏一样养一只真果蝇大脑替你打弹幕！** 100% 纯视觉识别（内置 `968 KB` 激光增强版 `128×128` 亚像素四通道复眼 ONNX 模型，零内存读取、零修改游戏）+ Janelia MaleCNS 真实果蝇连接组（Dale 定律 0 翻转）+ 一键导入任意游戏卡带 + 零代码「果蝇道馆」续训与「师父带徒弟」偷师。

### 🏆 v2.0.1 开源同款真机实测：100% 纯视觉打通官方未改版《泰西 Taisei Project v1.4.6》全 6 关！
- **真机环境**：100% 未修改官方原版 `Taisei Project v1.4.6`（`960×720 @ 60 fps`，`Easy · Bachelor's Degree · 博丽灵梦 ReimuA`），**0 内存读取、0 游戏修改、真实 X11 键盘输入**，使用本仓库完全一致的开源代码与 `plugins/models/flyking_danmaku_vision_v2.onnx`（`967.6 KB`, `245,828` 参数, `sha256: 80fc7e62...`）；
- **诚实通关成绩**：**ALL 6 STAGES CLEAR + 官方结局 CG & 职员表** · 最终得分 **`36,705,137`** · 擦弹 **`6,518`** · 通关剩余 **`2` 残机（♥♥）** · 如实使用官方续关 **`5` 次**（Stage 1/2/4 均 `0` 续关，纯视觉完整击破 6 面艾丽《Wave Theory》24 道正弦激光、《时空曲率》与终符《万物之理论》）；
- **官方录像零误差校验**：官方原生录像 `taisei_20261213_13-42-29-508_reimuA_easy.tsr`（`282 KB`）通过官方原版 `taisei --verify-replay` **`EXIT=0`** 完整复现校验！

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/h1neolzr7f/flyking-pro/blob/main/notebooks/train_flyking_colab.ipynb) · [一键下载安装包 (Releases)](https://github.com/h1neolzr7f/flyking-pro/releases) · [控制说明、评测结果与升级路线](docs/REVIEW_AND_VALIDATION.md) · [自动化检查](https://github.com/h1neolzr7f/flyking-pro/actions/workflows/checks.yml)

### 🎮 小白 3 步开玩（零代码、零命令行）
1. **下载解压即玩**：在 [GitHub Releases](https://github.com/h1neolzr7f/flyking-pro/releases) 下载 `FlyKingPro-Win64-Portable.zip`（或 Linux x64 包），完整解压后运行 `start_win.bat` / `./start.sh`，默认用浏览器打开大厅。新版便携包自带后端，不需要安装 Python、Node.js 或 Electron；旧 v2.0.0 包不具备此功能。Linux 便携包以 Ubuntu 22.04 x64 为构建基线，接管真实游戏需 X11。便携包不附带 FFmpeg；如需导出 MP4，请安装 FFmpeg 并加入 PATH。
2. **插游戏卡带**：打开你电脑里任意东方（TH06–TH19 / 泰西）、街机弹幕或肉鸽游戏 → 点 **「扫描并锁定我的游戏」**（冷门新游戏只需框一下画面 + 点一下主角，一键存成可分享的 `.json` 游戏卡带）；
3. **启停果蝇**：选好皮肤和打法后，通过大厅按钮启停。`F8` / `F9` 在浏览器大厅有焦点时可用；切回游戏后用这两个全局快捷键需运行 Electron 桌面端。

### 🏋️ v2.0 重磅新功能：果蝇道馆（自己训练专属果蝇！）
- **性格滑块零代码续训**：直接从预训练王者脑 `L2_slim2k_noMB` 出发，拖动「进攻欲望 / 保命谨慎 / 擦弹贪分 / 炸弹果断」4 个滑块，普通电脑 30 秒~2 分钟就能训出新 `.npz` 果蝇脑卡带（严格锁死 Dale 定律 0 翻转）；
- **师父带徒弟（纯视觉看你打 30 秒）**：导入新游戏后点 **「让果蝇看我打一局」**，你自己手打 15~30 秒，果蝇通过纯视觉复眼偷师你的走位节奏并微调适配；
- **零显卡一键云端超进化**：点击顶部 **Open in Colab** 按钮，在免费/Pro 云端 GPU 上跑深度演化并下载 `.npz` 拖回 `plugins/brains/` 即可生效！
- **内置 `968 KB` 激光增强四通道纯视觉复眼 ONNX (`plugins/models/flyking_danmaku_vision_v2.onnx`)**：单次前向 **`6.36 ms`（CPU / 157 FPS）** / **`1.18 ms`（CUDA / 849 FPS）**，在 6 关真实留出训练评估汇总上报告 **Bullet Precision `0.929` / Recall `0.991`**（注：此为离线训练留出评估汇总值，仓库未随包附带逐帧验证集原始 JSON），同时输出 **敌弹 & 连续曲线激光（含真实弹幕半径估算）+ 自机核心 + Boss 坐标 + 火力道具** 四路 `128×128` 亚像素热力图，抗雪地/高特效背景干扰，全版本东方与弹幕游戏通用！

![FlyKing Pro v1.1 Boli Yingmeng 3D Cosplay & 23k Brain](assets/preview_v6_boli_yingmeng.png)
![FlyKing Pro v1.1 16:9 Bilibili Dual-Pane Cinema Export](assets/preview_v6_bilibili_dual_pane.png)
![FlyKing Pro Transparent Desktop Overlay](assets/preview_v4_webgl_overlay.png)

---

## 核心亮点

1. **接管玩家自己的真游戏（零内存修改 · 绿色视觉代打）**
   - 自动扫描电脑里打开的真游戏窗口（内置 12 款《东方红魔乡/妖妖梦/永夜抄》《吸血鬼幸存者》《土豆兄弟》《以撒》《挺进地牢》《4399 网页弹幕》等配置，也支持任意 PC/网页游戏鼠标拉框选区 + 点选主角锁色）。
   - **输入保护**　Windows 扫描码与可选虚拟手柄。截屏前后检查焦点，画面失效时暂停输入，驱动超过 250 ms 没收到更新时尝试释放按键。
   - **高精视觉引擎**：`PER_MONITOR_AWARE_V2` 纯客户区截屏 + 2× 质心弹幕追踪 + **连续 Boss 激光束离散识别** + 时序背景消除 + 菜单静止自动停火 + 可选 `plugins/models/*.onnx` 神经检测器挂钩。
   - **离线 8 关全流派试炼场**：没开游戏也可直接在内置 8 关 Boss 试炼场体验（支持手操 + `F8` 召唤果蝇王丝血救场 + 一键切换 **`👁️ 复眼视角`**）。

2. **原版级 3D WebGL 真蝇沉浸系统（融合 MIT `desktop-fly` 3D 引擎 + CC BY 4.0 MaleCNS 全脑）**
   - 🧠 **23,000 真实电镜胞体 3D 蝴蝶全脑 (`GlassBrainWidget`)**：直接提取官方 **Janelia/Google MaleCNS v1.0（CC BY 4.0）** 23,000 个纯脑部真实 3D EM 胞体坐标，采用 Three.js `AdditiveBlending` 点云 + 56 槽白炽 3D 神经闪光球池 + 黄金巨纤维逃逸神经 `DNp01` + 3D `Raycaster` 点击脑区模拟刺激 + 底部神经脉冲光栅（左脑蓝/右脑橙 + 转向差黄线）。
   - 🪰 **3D 写实六足活蝇桌宠 & 全桌面自由爬行 (`FreeRoamDesktopFlyLayer`)**：完整移植 `DenisSergeevitch/desktop-fly`（MIT）Three.js 六足写实果蝇模型、条纹腹部贴图、三角步态与 `PCFSoftShadowMap` 软阴影，内置 **6 套 3D 可穿戴 Cosplay 皮肤实时切换**：
     - 🎀 **博丽蝇梦 / 傅丽蝇梦**（红白巫女大蝴蝶结 + 悬浮阴阳玉）
     - ⚡ **雷霆战蝇**（钴蓝战机双翼离子推进器 + 战术目镜）
     - 🦸 **超蝇 (Super Fly)**（3D 动态飘扬红披风 + 黄金 S 胸章 + 镭射红眼）
     - 👑 **黄金弹幕皇**（24K 流金躯体 + 3D 五尖黄金王冠）
     - 🎧 **电竞战蝇**（暗黑碳纤机甲 + 3D 发光 RGB 电竞耳麦）
     - 🪰 **野生原版真蝇**（1:1 原版写实果蝇）
     同时支持 **鼠标靠近惊飞（`LC4/DNp01` 联动）**、**窗口边缘落脚巡逻**、**`🍌 喂香蕉糖水`（微距特写伸口器舔 3D 香蕉）**、**`🧼 搓脸理毛`**、**`🧭 预测光环`（16 方向安全通道 + 下一帧预测矢量）**、**`💥 狂暴肘击流`**、**`💣 危险阈值自动 Bomb`**，以及真游戏代打 **`⚡ 省电`** 30fps 核显节流。
   - 🐝 **纯正「嗡嗡嗡」标点情绪语 + Web Audio 标点韵律嗡鸣合成**：果蝇本体只用纯正「嗡嗡嗡」与丰富标点表达情绪（如得意 `嗡——！！嗡嗡~♡`、受惊 `嗡！？嗡嗡嗡！！！⚡`、理毛 `嗡… 嗡~。`），内置 3 套人设标点风格（156 条纯嗡语）与实时标点韵律嗡鸣合成器，搭配人类/观众蝇弹幕直播间充当「嘴替翻译」，喜剧反差拉满！
   - 👁️ **六角蜂窝复眼雷达 + 双模式复眼 POV 滤镜 + 生物声学引擎**：真实六边形小眼阵列雷达、真游戏/沙盒一键切换六边形复眼视角，以及可开关的 195–248Hz 动态振翅与膜片钳脑电点击音。

3. **CPU 推理卡带与对照组**

   | 卡带 | 图节点 | 连接 | 下降神经元 | 用途 |
   |---|---:|---:|---:|---|
   | L2_slim2k_noMB | 1,131 | 11,814 | 56 | 默认轻量回路 |
   | L1_slim2k_mb | 2,000 | 25,346 | 56 | 含蘑菇体 |
   | L0_tierA_full | 6,497 | 305,852 | 161 | Tier-A 大型子图 |
   | C0_dumb_fly | 1,131 | 11,814 | 56 | L2 固定增益与随机读出 |

   23,000 个背景胞体用于展示。卡带节点数、渲染采样数和刺激目标数分别统计。缺失原始坐标时标明模拟布局。推理时保留原边权符号。

   **离线试炼场同种子配对统计（[`docs/arena-l2.jsonl`](docs/arena-l2.jsonl)，`n=10` 种子 `90009..90018`，0 重复配对，V2.0 配对 Bootstrap 95% CI）**：
   - **对照 6 组弱基线/消融对照**（`geometry` / `stateless` / `no_feedback` / `feedforward_dag` / `fixed_random_readout` / `zero_synapses`）：`trained` 均以 `10/10 vs 0/10` 通关显著胜出（`p = 0.001`）。
   - **对照 6 行规则强几何基线 `geometry_aimed`**：
     - 通关率 `clear`：`10/10 vs 10/10`（`p = 1.000`，`INCONCLUSIVE`）
     - 平均受击 `hits`：`0.30 vs 0.60`（`Δ = -0.30`，95% CI `[-0.80, +0.20]`，`p = 0.281`，`INCONCLUSIVE`）
     - 无伤通关 `no_hit`：`7/10 vs 5/10`（`Δ = +0.20`，95% CI `[-0.20, +0.60]`，`p = 0.372`，`INCONCLUSIVE`）
     - 平均擦弹 `grazes`：`515.1 vs 392.2`（`Δ = +122.9`，95% CI `[+91.5, +153.2]`，`p = 0.001`，`PROMOTED`）
     - 通关帧数 `frames`：`5093.1 vs 5320.2`（`Δ = -227.1` 更快，95% CI `[-385.1, -76.7]`，`p = 0.003`，`PROMOTED`）

     完整消融表与归因边界见 [docs/REVIEW_AND_VALIDATION.md](docs/REVIEW_AND_VALIDATION.md)。

4. **自动/手动 `F6` 一键直出 16:9 B站双屏大片 MP4 & GIF**
   - 自动合成 **854×480 (16:9) 双栏分屏**（左：全脑神经热点 + 8×8 复眼雷达 + 16 方向预测罗盘 + Style & 嗡嗡语字幕｜右：实战游戏画面），并混入 **44.1kHz 立体声真蝇嗡鸣与街机和弦 AAC 音轨**，导出直接可发 B 站 / 抖音！

---

更新便携发布时，在 `main` 上递增 `portable-release.txt`，CI 会在 Windows 和 Linux 的解压启动检查通过后创建新 Release；也保留手动推送版本标签的发布方式。

## 源码开发启动

以下步骤适用于开发源码；便携下载请使用上面的启动方法。Electron 的透明桌面悬浮窗及系统级快捷键属于桌面端，不随浏览器便携包提供。

### 1. Linux / macOS 一键启动
```bash
git clone https://github.com/h1neolzr7f/flyking-pro.git
cd flyking-pro
./start.sh
# 浏览器打开 http://127.0.0.1:8765/              (Studio 电竞指挥台)
# 或打开     http://127.0.0.1:8765/?mode=overlay (透明桌面悬浮窗)
```

### 2. Windows 一键启动 / 商业双窗口 Electron 桌面端
```bat
start_win.bat
```
```bash
# 或以 Electron 透明双窗口运行（带全局热键 F6/F7/F8/F9/F10 与防自截保护）
cd desktop
pnpm install
node node_modules/electron/install.js
pnpm build && pnpm electron:start
```

### 3. 打包成 Windows 零依赖独立安装器 (`FlyKingPro_Setup.exe`)
```powershell
powershell -ExecutionPolicy Bypass -File scripts/build_windows_bundle.ps1
```

---

## 全局快捷键

| 快捷键 | 功能 |
|---|---|
| `F8` | **一键丝血救场 / 果蝇代打接管**（再按交还玩家操控） |
| `F7` | 循环切换流派（👑装逼擦弹 → 🧘零伤禅意 → 🔥丝血救场） |
| `F6` | 立即抓拍带真蝇嗡嗡音轨的高光 **MP4 + GIF** |
| `F9` | **紧急停机**（立刻释放全部虚拟按键并切回人工） |
| `F10` | 显示 / 隐藏无边框透明桌面悬浮窗（内置防自截保护） |

---

## 开放插件 SDK（`plugins/` 热插拔）

- `plugins/games/*.py`：继承 `flyking.plugins_sdk.base.GameAdapter` 即可接入任意新游戏。
- `plugins/voices/*.json`：新增自定义果蝇嗡嗡语人设与标点风格。
- `plugins/models/*.onnx`：放入轻量 YOLOv8/Nano ONNX 模型自动增强复杂背景弹幕识别。
- `plugins/brains/*.json`：挂载社区训练的全新连接组 `.npz` 大脑卡带。

## 自动化测试

```bash
(cd backend && PYTHONPATH=src .venv/bin/python -m pytest -q tests)
(cd desktop && pnpm build)
```

## 开源协议与致谢

- 本项目源代码采用 **[MIT License](LICENSE)** 开源。
- 3D Three.js 写实果蝇模型、六足运动学与 WebGL 3D 全脑点云渲染架构移植并致谢 **[`DenisSergeevitch/desktop-fly`](https://github.com/DenisSergeevitch/desktop-fly)**（MIT License）。
- 全部果蝇连接组与 23,000 全脑 3D 电镜胞体坐标均源自官方 **[Janelia / Google MaleCNS v1.0](https://male-cns.janelia.org/download/)**（**CC BY 4.0** 商业友好许可，未混入任何 CC BY-NC 数据）。详见 [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)。
