# FlyKing Pro · 超级果蝇电玩高手 🪰⚡

> 用游戏画面识别玩家和弹幕，通过 MaleCNS 果蝇连接组子图与训练读出层选择动作。支持离线试炼、桌面接管、3D 可视化与高光导出，控制循环目标为 60 Hz。

[控制说明、评测结果与升级路线](docs/REVIEW_AND_VALIDATION.md) · [自动化检查](https://github.com/h1neolzr7f/flyking-pro/actions/workflows/checks.yml)

**首次使用**　先在离线试炼场体验。桌面自动护航默认关闭。F9 会停止接管并关闭护航，按 F8 或主动开启护航可解除锁定。浏览器快捷键需要页面焦点，Electron 全局快捷键请检查冲突提醒。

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

   23,000 个背景胞体用于展示。卡带节点数、渲染采样数和刺激目标数分别统计。缺失原始坐标时标明模拟布局。推理时保留原边权符号，训练策略的成绩见上方评测记录。

4. **自动/手动 `F6` 一键直出 16:9 B站双屏大片 MP4 & GIF**
   - 自动合成 **854×480 (16:9) 双栏分屏**（左：全脑神经热点 + 8×8 复眼雷达 + 16 方向预测罗盘 + Style & 嗡嗡语字幕｜右：实战游戏画面），并混入 **44.1kHz 立体声真蝇嗡鸣与街机和弦 AAC 音轨**，导出直接可发 B 站 / 抖音！

---

## 快速启动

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
