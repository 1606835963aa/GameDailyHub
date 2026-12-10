<div align="center">

<img src="./ui/logo.png" alt="次元总控 Logo" width="112" height="112" />

# 次元总控 · Dimension Daily Hub

**多游戏自动化总控桌面中心 · AI 养成规划 + 开源脚本统一编排 + 三套高定皮肤**

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D7?style=flat-square)](#)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square)](#)
[![License](https://img.shields.io/badge/License-MIT-7280ff?style=flat-square)](./LICENSE)

*不重写、不魔改各游戏底层视觉脚本，而是将社区成熟开源项目统一收纳进一个高颜值独立 Windows 桌面端：*  
*清晰的一/二级信息层级 · 三套原生级皮肤一键切换 · 定时接管与串行防冲突 · AI 养成与日程规划。*

</div>

---

## ✨ 核心特性

- 🎨 **三套高定皮肤系统（一键实时切换 + 自动记忆）**：
  - **现代星海（Modern Atelier）**：通用高级现代深色桌面美学，呼应星海紫金罗盘星猫 Logo；
  - **液态苹果（Apple macOS）**：macOS Sequoia 级通透磨砂侧栏、分段式二级页签与纯白悬浮浮岛；
  - **塞西莉亚纸韵（Editorial Paper）**：温润棉纸肌理 + 深松墨绿衬线排版 + 胭脂粉锚点与双细线杂志丝带。
- 🧭 **清晰有序的一级 / 二级菜单信息架构**：
  - 一级侧栏严格分组（`00 总览索引` / `托管游戏` / `自动化调度` / `外观与偏好`）；
  - 每个游戏与模块内置独立二级页签，一屏只聚焦一件事，告别“满屏表格与卡片套娃”。
- 🎯 **《三角洲行动》绿联 NAS 联动**：
  - 直连 [MaaDeltaForce-NAS](https://github.com/1606835963aa/MaaDeltaForce) 实时读取上号状态、4 个制造台倒计时与容器内存，支持一键暂停防顶号并原生内嵌完整 NAS 控制台。
- 🌱 **《星布谷地》日切、活动日历与格连菜市**：
  - 内置 `06:00` 日切与 `12:00 / 20:00` 刷价倒计时、活动截止日历、格连菜市 `200` 配额最优串门收益测算，联动本地 [MaaPetit](https://github.com/architect9331/MaaPetit)。
- ⚡ **《绝区零》养成规划与驱动盘看板**：
  - 独立拆分为「养成总览与体力」「升级材料进度」「驱动盘 1–6 号位」三个子页，自动给出每日 240 体力优先刷取建议，联动本地 [ZenlessZoneZero-OneDragon](https://github.com/OneDragon-Anything/ZenlessZoneZero-OneDragon)。
- ⏱️ **确定性 PC 串行调度 & AI CLI（`cli.py`）**：
  - 支持 **固定定时接管窗口** 与 **手动/对话一键顺序开肝**，内置 PC 串行互斥锁，可选完事息屏或自动睡眠。

---

## 🚀 快速开始

> ⚠️ **路径红线**：请务必将本项目放置于**纯英文、无空格的物理路径**（例如 `Z:\GameDailyHub` 或 `D:\GameDailyHub`），否则《绝区零》一条龙等工具会因检测到中文路径而拒绝启动。

```powershell
git clone https://github.com/1606835963aa/GameDailyHub.git
cd GameDailyHub
python -m pip install -r requirements.txt
copy config\runners.example.yaml config\local.yaml
```

将第三方开源运行包解压至 `runners/`（已由 `.gitignore` 排除，不会入库）：
- `runners/MaaPetit/` → [MaaPetit Releases](https://github.com/architect9331/MaaPetit/releases)
- `runners/ZenlessZoneZero-OneDragon/` → [ZenlessZoneZero-OneDragon Releases](https://github.com/OneDragon-Anything/ZenlessZoneZero-OneDragon/releases)

启动独立桌面软件：双击根目录 **`start_app.bat`**，或运行 `python desktop_app.py`。

### CLI 与 AI 助手联动

```powershell
python cli.py summary --json          # 供 AI 读取三款游戏实时状态与规划简报
python cli.py delta pause             # 一键暂停绿联 NAS 三角洲防顶号
python cli.py run-now --post-action sleep  # 触发桌面总控按顺序清完 PC 日常并睡眠
```

---

## 🧪 运行测试

```powershell
python -m pytest -v
```

## ⚠️ 免责声明

- 本项目仅为多游戏日常规划看板与外部开源自动化工具的本地编排外壳，不包含任何游戏内存读写、封包修改或反作弊绕过逻辑。
- 使用第三方自动化工具存在违反游戏用户协议的潜在风险，请自行评估并承担相应后果。

## 🧾 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
