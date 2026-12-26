# GPT 额度管家

轻量级 macOS 桌面看板，用于统一监控多个 ChatGPT / Codex 账号的剩余配额与刷新周期。

## 主要功能
- 多账号额度汇总与实时刷新状态展示
- 本地 `server.mjs` 服务驱动，配合简洁桌面 Web 界面
- 开箱即用，不含任何个人账号凭证

## 目录结构
- `server.mjs`：本地服务与配额聚合接口
- `public/`：极简前端看板界面
- `scripts/`：辅助启动与构建脚本
- `assets/`：应用图标与静态资源

## 本地运行
```bash
node server.mjs
```
