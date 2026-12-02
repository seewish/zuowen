# 海洋学习屋

家庭学习工具：**听写默写** + **作文辅导**，二合一。

## 目录结构

```
index.html            总首页（双入口）
dictation/            听写默写应用
  index.html            主界面（海洋主题）
  app.js                业务逻辑
  chars.js              原创角色 SVG 资源库
  sw.js                 Service Worker（离线缓存）
  manifest.json         PWA 配置
  lib/builtin.js        教材词库（语文 12 册 + 英语 10 册）
  vendor/               OCR 引擎与语言包
writing/              作文小导师应用
  index.html            主界面（海洋主题）
```

## 功能

**听写默写**：语音报词、录音批改、错词本、拍照导入（OCR）、教材词库、多孩子账号、护眼模式、离线可用。

**作文辅导**：20 问思路启发、拍照识题、录音说题、进度条。调用火山方舟 API，需要用户自行填写 API Key（仅存内存，刷新清空）。

## 说明

- 纯前端静态站，GitHub Pages 托管
- 所有数据存于浏览器本地（localStorage / IndexedDB），不上传服务器
- 所有图形为原创手绘 SVG，与任何既有动画角色无关
