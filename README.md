<div align="center">

# Game Daily Hub

**多游戏自动化总控桌面中心 · AI 养成规划 + 开源脚本统一编排**

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D7?style=flat-square)](#)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square)](#)
[![License](https://img.shields.io/badge/License-MIT-14b8a6?style=flat-square)](./LICENSE)

*不重写、不魔改底层游戏脚本，而是把社区成熟的开源自动化项目统一收纳到一个独立桌面软件中：*  
*固定定时接管或一键串行清日常 + 统一仪表盘 + AI 养成/日程规划。*

</div>

---

## ✨ 为什么做这个项目？

同时玩多款日常/养成类游戏时，最消耗精力的并不是“没有开源脚本”，而是：
- 每个游戏各自一个工具、各自一个窗口，每天要手动挨个点开、盯着防止抢键鼠；
- 云端（NAS）和本机 PC 的运行状态分散，容易忘记暂停防顶号或错过满仓提醒；
- 每天上线不知道体力往哪花、养成材料差多少、驱动盘哪几个位置该先换、活动什么时候截止。

**Game Daily Hub** 采用 **「大脑（AI 规划） + 脊髓（独立桌面总控） + 四肢（原版开源运行器）」** 三层解耦架构，让底层工具继续享受社区原版更新，上层由一个清爽的 Windows 原生桌面客户端统一掌控。

---

## 🧩 架构与当前支持的游戏

```mermaid
flowchart LR
    USER["玩家 / AI 助手 (CLI & JSON)"] --> APP["Game Daily Hub 独立桌面端<br/>(pywebview 原生窗口 + FastAPI 引擎)"]

    subgraph HUB["脊髓：确定性调度与聚合"]
        APP --> LOCK["PC 串行互斥调度器<br/>定时接管窗口 · 一键顺序开肝 · 完事息屏/睡眠"]
        APP --> PLAN["养成与日程数据仓库<br/>绝区零养成进度 · 星布谷地日历与菜市行情"]
    end

    subgraph RUNNERS["四肢：独立开源运行器（不魔改、保留原版更新）"]
        DF["《三角洲行动》MaaDeltaForce-NAS<br/>绿联/Linux NAS 7×24 云端收菜"]
        MP["《星布谷地》MaaPetit<br/>Windows 本地日常领奖 / 钓鱼"]
        ZZZ["《绝区零》ZenlessZoneZero-OneDragon<br/>Windows 本地日常 / 清体力"]
    end

    APP <-->|"局域网 HTTP + 内嵌控制台"| DF
    LOCK -->|"串行拉起"| ZZZ
    LOCK -->|"冷却后串行拉起"| MP
```

### 核心模块一览

1. **🏠 总览仪表盘（独立桌面软件）**
   - 实时聚合三款游戏核心状态、倒计时与进度条；
   - 提供唯一主按钮 **「一键顺序开肝 PC 日常」** 与全局 PC 执行互斥锁，绝不让多款游戏同时抢前台；
   - 自动汇总 **「今日 3 分钟人工速清清单」**（只提示自动化做不了的满仓清仓、临近截止活动与体力方向）。
2. **🎯 《三角洲行动》NAS 控制台联动**
   - 直连 [MaaDeltaForce-NAS](https://github.com/1606835963aa/MaaDeltaForce) 局域网接口，实时查看后端是否上号、4 个特勤处制造台倒计时与容器内存；
   - 支持 **一键暂停防顶号 / 恢复调度 / 立即收一次**，并在桌面软件内直接原生嵌入完整 NAS 控制台。
3. **🌱 《星布谷地》活动日历与格连菜市行情**
   - 内置服务器时区 `06:00` 日切与 `12:00 / 20:00` 格连菜市刷价倒计时；
   - 维护长期活动日历与截止提醒；
   - 内置 **格连菜市最优出货测算器**：结合每日 `200` 收购上限、非当期半价折损、本星与好友星球倍率，一键算出本星卖 vs 串门卖最高收益方案；
   - 读取本地 [MaaPetit](https://github.com/architect9331/MaaPetit) 任务页签并支持受控拉起。
4. **⚡ 《绝区零》角色养成与驱动盘看板**
   - 按优先级管理角色养成队列（等级、核心技、升级材料进度条、1–6 号位驱动盘套装/主词条/有效副词条与毕业状态）；
   - 根据材料与驱动盘缺口自动给出 **今日 240 体力优先刷取建议**；
   - 对接本地 [ZenlessZoneZero-OneDragon](https://github.com/OneDragon-Anything/ZenlessZoneZero-OneDragon)（强制纯英文无空格路径守卫）。
5. **⏱️ 固定定时接管 & AI 命令行驱动（`cli.py`）**
   - 不做不稳定的后台偷点鼠标，采用清晰可控的 **「固定时间将电脑交给总控」** 或 **「随时手动/对 AI 下令一键开肝」**；
   - 支持全部跑完后自动息屏或 Windows 睡眠；
   - 提供 `cli.py` 供 AI 助手（Antigravity / Codex / Claude Code）直接读取今日简报、控制三角洲防顶号或触发顺序开肝。

---

## 🚀 快速开始

### 1. 环境准备

> ⚠️ **路径红线**：请务必将本项目克隆或放置到**纯英文、无空格的物理路径**（例如 `Z:\GameDailyHub` 或 `D:\GameDailyHub`），否则《绝区零》一条龙等底层工具会因检测到中文路径而拒绝启动。

```powershell
git clone https://github.com/1606835963aa/GameDailyHub.git
cd GameDailyHub
python -m pip install -r requirements.txt
```

### 2. 配置本地运行器与 NAS 地址

复制示例配置为本地私有配置（`config/local.yaml` 已写入 `.gitignore`，不会提交到 Git）：

```powershell
copy config\runners.example.yaml config\local.yaml
```

将各开源项目官方 Release 包解压至 `runners/` 目录（同样已由 `.gitignore` 排除）：
- `runners/MaaPetit/` → [MaaPetit Releases](https://github.com/architect9331/MaaPetit/releases)
- `runners/ZenlessZoneZero-OneDragon/` → [ZenlessZoneZero-OneDragon Releases](https://github.com/OneDragon-Anything/ZenlessZoneZero-OneDragon/releases)（推荐 `WithRuntime-Full.zip`）
- 三角洲 NAS 版地址在 `config/local.yaml` 或软件「定时接管与设置」页填入即可。

### 3. 启动独立桌面软件

双击根目录的 **`start_app.bat`**，或在终端执行：

```powershell
python desktop_app.py
```

### 4. CLI 与 AI 助手联动

```powershell
# 查看三款游戏今日状态与规划简报（--json 便于 AI 解析）
python cli.py summary
python cli.py summary --json

# 控制绿联 NAS 三角洲一键暂停/恢复防顶号
python cli.py delta pause
python cli.py delta resume

# 通知运行中的桌面总控立刻按顺序执行 PC 日常
python cli.py run-now --post-action sleep
```

---

## 🧪 运行测试

```powershell
python -m pytest -v
```

---

## ⚠️ 风险提示与免责声明

- 本项目仅作为**个人日常规划看板与外部开源脚本的本地编排外壳**，不包含任何游戏内存读写、封包修改或反作弊绕过代码。
- 使用任何第三方游戏自动化工具均存在违反游戏用户协议的风险，请在充分了解风险的前提下自行评估使用范围，一切后果由使用者自行承担。
- 严禁将个人内网地址/密码、米游社 Cookie、Webhook 密钥或第三方运行包登录缓存提交至公开 Git 仓库。

## 🧾 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
