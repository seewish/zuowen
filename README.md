# 海洋学习屋

家庭学习三件套：**听写默写** · **作文小导师** · **AI 错题本**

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
cuoti-ai/             错题 AI 助手
  index.html            拉错题 → AI 举一反三 → 回写入库
```

## 三个模块

**听写默写**（`dictation/`）
语音报词、录音批改、错词本、拍照导入（OCR）、教材词库 22 册、多孩子账号、护眼模式、离线可用。数据存浏览器 localStorage / IndexedDB。

**作文小导师**（`writing/`）
20 问思路启发、拍照识题、录音说题、提问进度条、对话历史（可查可清）。调用火山方舟 API，需要自行填 Key。

**AI 错题本**（`cuoti-ai/` + 本地后端）
错题本主体是本地 Python 服务（SQLite + 艾宾浩斯复习计划），代码未重写。本模块负责：
1. 从本地错题本拉待处理错题
2. 调火山方舟生成**举一反三变式题** + **错因分析** + **薄弱点诊断**
3. 结果回写错题本入库

## API Key

- 端点 `https://ark.cn-beijing.volces.com/api/v3/responses`
- 模型 `doubao-seed-2-1-pro-260915`
- 默认**仅存内存**，刷新即清空
- 勾选「记住 Key」后存 `localStorage['ocean_ark_key']`，**作文页与错题 AI 页全站共享**

## 历史保留

- 超过 **6 个月**的记录自动删除
- 同类超过 **500 条**时，从最早的开始删
- 应用启动时 + 每次写入后执行

## 错题本本地后端改动

`cuoti-ben/server/app.py` 新增（原有逻辑零改动）：
- CORS 中间件 + `OPTIONS` 预检
- `GET /api/ai/pending` —— 拉待处理错题
- `POST /api/ai/result` —— AI 结果回写

配置文件 `config/settings.ini`：
```ini
ALLOW_AI_PAGE = 1
AI_ALLOW_ORIGIN = "https://seewish.github.io,http://127.0.0.1:8910,http://localhost:8910"
```

## 说明

- 纯前端静态站，GitHub Pages 托管
- 听写与作文的数据存浏览器本地，不上传服务器
- 错题本的数据在本地 SQLite，需电脑运行错题本服务，手机同 WiFi 访问
- 所有图形为原创手绘 SVG，与任何既有动画角色无关
