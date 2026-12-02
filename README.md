# 海洋学习屋

家庭学习三件套：**听写默写** · **作文小导师** · **AI 错题本**

全部离线可用，**不依赖电脑开机**。

## 目录结构

```
index.html            总首页（三模块入口）
.nojekyll             禁用 Jekyll 构建（保护 vendor 里的 .gz 语言包）
chars.js              原创角色 SVG 资源库（全部手绘，无外部素材）
shared/
  key.js              共享 API Key 管理（内存 / localStorage 开关）
  history.js          历史清理（6 个月 + 单类 500 条上限）
dictation/            听写默写
  index.html            海洋主题主界面
  app.js                业务逻辑（88 个函数）
  history.js            历史清理钩子
  sw.js                 Service Worker（离线缓存）
  manifest.json         PWA 配置
  lib/builtin.js        教材词库（语文 12 册 + 英语 10 册）
  vendor/               OCR 引擎 + 中英语言包
writing/              作文小导师
  index.html            海洋主题主界面
  history.js            对话历史持久化
cuoti/                AI 错题本（纯前端版）
  index.html            界面（沿用原版 10 个视图，套海洋主题）
  cuoti-local.js        本地数据层（IndexedDB，移植原 Python 全部算法）
  data/
    题库.json            35 道主题 + 72 道配套变式
    知识点.json          39 个知识点及掌握度
    错题.json            原有错题记录
```

## 三个模块

**听写默写**（`dictation/`）
语音报词、录音批改、错词本、拍照导入（OCR）、教材词库 22 册、多孩子账号、护眼模式、离线可用。数据存浏览器 localStorage / IndexedDB。

**作文小导师**（`writing/`）
20 问思路启发、拍照识题、录音说题、提问进度条、对话历史（可查可清）。调用火山方舟 API。

**AI 错题本**（`cuoti/`）
原为本地 Python + SQLite 桌面应用，现已完整移植到浏览器：

- 界面沿用原版 10 个视图（孩子首页 / 答题 / 批改 / 家长视图 / 知识点 / 错题本 / 小卷…）
- `cuoti-local.js` 用 IndexedDB 替代 SQLite，**移植了 db.py 的全部算法**：
  三阶段进度、连续通过计数、答错退回 T+1、艾宾浩斯复习日推算、薄弱点排序、抽卷配额、题目相似度匹配
- AI 助手（家长视图内）：拉错题 → 出 **3 道举一反三变式题** + **错因分析** + **薄弱点诊断** → 回写错题本
- 数据只存在当前设备浏览器，**不需要电脑开机、不需要服务器**

## API Key

- 端点 `https://ark.cn-beijing.volces.com/api/v3/responses`
- 模型 `doubao-seed-2-1-pro-260915`
- 默认**仅存内存**，刷新即清空
- 勾选「记住」后存 `localStorage['ocean_ark_key']`，**作文页与错题本 AI 助手全站共享**

## 历史保留

- 超过 **6 个月**的记录自动删除
- 同类超过 **500 条**时，从最早的开始删
- 应用启动时 + 每次写入后执行

## 已去掉的功能

按需求，网页版不再提供：企微机器人推送、照片文件上传、定时提醒、局域网二维码。

## 说明

- 纯前端静态站，GitHub Pages 托管
- 听写、作文、错题本的数据都存浏览器本地，不上传服务器
- 所有图形为原创手绘 SVG，与任何既有动画角色无关
