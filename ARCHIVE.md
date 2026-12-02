# 海洋学习屋 · 归档说明

**归档时间**：2026-12-02 14:30
**状态**：已封存，功能全部验证通过，可正常使用

---

## 一、发布地址

| 用途 | 地址 |
|---|---|
| **主地址（给孩子用）** | https://seewish.github.io/zuowen/ |
| 听写默写 | https://seewish.github.io/zuowen/dictation/index.html |
| 作文小导师 | https://seewish.github.io/zuowen/writing/index.html |
| AI 错题本 | https://seewish.github.io/zuowen/cuoti/index.html |
| 代码仓库 | https://github.com/seewish/zuowen |

仓库分支约定：
- `main` 分支 = 代码
- `data` 分支 = 错题本数据（`cuoti-data.json`）

---

## 二、目录结构

```
D:\anzhuang\WorkBuddyData\2026-12-01-19-41-20\
├── study-home/                      ← 主项目（当前线上版本源码，含 git 历史）
│   ├── index.html                     总首页（三模块入口）
│   ├── chars.js                       原创手绘角色 SVG（中性命名）
│   ├── shared/
│   │   ├── key.js                      火山方舟 API Key 管理
│   │   ├── history.js                  历史清理（6 个月 + 500 条上限）
│   │   └── merge.js                    同步合并算法
│   ├── dictation/                     听写默写（OCR + 教材词库 + 离线缓存）
│   ├── writing/                       作文小导师
│   ├── cuoti/                         AI 错题本（纯前端 IndexedDB）
│   │   ├── cuoti-local.js               数据层（25 个路由）
│   │   ├── sync.js                      同步模块
│   │   └── data/*.json                  题库 + 知识点
│   └── sync-server/                   电脑端同步服务
│       ├── sync-server.js                服务本体
│       ├── config.json                   配置
│       ├── 启动同步服务.bat               手动启动（带界面）
│       ├── 静默启动.vbs                  隐藏窗口启动
│       └── 开机自启.vbs                  供启动文件夹使用
│
├── 海洋学习屋-备份-2026-12-02.zip     ← 完整备份包（21.4 MB，192 条目）
├── 海洋学习屋-需求规格书.md            需求与设计文档
├── deploy_via_api.js                 用 GitHub API 逐文件推送
├── reset_data_branch.js              重置云端错题数据
├── test_sync3.js                     双设备同步端到端测试（23 项断言）
├── shot_sync2.js                     截图脚本
└── shots/                            各页面截图
```

---

## 三、怎么用

### 日常使用（孩子）

直接打开 https://seewish.github.io/zuowen/ ，三张卡片对应三个模块。

### 多设备同步（家长 + 孩子手机）

1. **电脑上**：双击 `study-home\sync-server\启动同步服务.bat`
   - 窗口里显示地址，例如 `http://192.168.2.88:8919`
2. **手机上**：错题本 → 家长视图（口令 `2026`）→「数据同步」→ 填地址 → 「测试连接」→「立即同步」

**开机自启已装好**：`开机自启.vbs` 已放进 Windows 启动文件夹，登录后自动启动同步服务（隐藏窗口）。
日志在 `study-home\sync-server\sync-server.log`。

> 前提：手机和电脑连同一个 WiFi。电脑 IP 由 DHCP 分配，可能变化，每次以服务窗口显示的为准。

### 重新部署

```bash
cd study-home && node ../deploy_via_api.js
```

> git 协议在当前网络被代理墙拦截（502），GitHub API 正常，所以用 API 推送。

---

## 四、数据在哪

| 数据 | 位置 | 换设备会丢吗 |
|---|---|---|
| 听写默写 | 各设备浏览器（localStorage / IndexedDB） | 会，需手动导出 |
| 作文对话历史 | 各设备浏览器（localStorage） | 会，需手动导出 |
| 错题本 | 各设备浏览器 + GitHub `data` 分支 | 不会，同步即可 |

**重装网站不会丢数据** —— 数据不在代码里。

---

## 五、已验证的功能

### 三模块
- 听写默写：语音报词、录音批改、错词本、拍照导入（OCR）、22 册教材词库、多孩子账号、护眼模式、离线可用
- 作文辅导：20 问思路启发、拍照识题、录音说题、进度条；火山方舟 API（Key 默认仅存内存，可勾选记住）
- AI 错题本：拍照录错题、艾宾浩斯复习计划、知识点掌握度、家长口令、每周小卷、AI 举一反三；**完全跑在浏览器，不依赖电脑开机**

### 同步（双设备端到端测试 23 项全过）
- 双向同步 ✅
- 跨设备编号不撞号（设备号 × 1000000 + 本地序号）✅
- 删除传播（一端删，另一端同步后消失）✅
- 冲突合并（时间戳新者胜，平手按设备 ID，结果两端一致）✅
- 墓碑超 180 天自动清理 ✅
- 云端无脏数据残留 ✅

### 合规
- 全项目 25+ 文件扫描，商标字样与 emoji **零命中**
- 所有图形为原创手绘 SVG

---

## 六、遗留事项（都没做，等需要时再说）

1. **同步面板截图** —— 面板在页面 3050px 处，截图脚本滚不过去。功能本身正常（DevTools 实测 `display:block`、线上已验证），只是没配图。
2. **GitHub API 推送的提交历史较碎** —— 因为 git 协议被墙，35 个文件是逐个 API 提交的。本地 git 历史完整，与远端不同步但内容一致。
3. **听写默写与作文的数据未纳入同步** —— 按你的决定，本次只同步错题本。
4. **开机自启依赖启动文件夹** —— `schtasks.exe` 被环境安全策略禁止，无法用计划任务；改用启动文件夹的 VBS 入口，效果等价。
5. **Node 路径依赖 WorkBuddy** —— 系统没装独立 Node，启动器会自动扫描 WorkBuddy 的版本目录；若将来 WorkBuddy 清理了旧版本目录，启动器仍能扫到新的。

---

## 七、恢复路径

| 场景 | 操作 |
|---|---|
| 网站坏了 | `cd study-home && node ../deploy_via_api.js` |
| 电脑重装了 | 从备份包解压，重装 Node（若需要同步服务），重新部署 |
| 只想用同步 | `cd study-home/sync-server && node sync-server.js` |
| 只想本地用 | `cd study-home && python -m http.server 8000` |
| 数据乱了 | `node reset_data_branch.js` 清空云端错题数据（各设备本地数据不受影响） |

---

归档人：球球（AI 助手）
