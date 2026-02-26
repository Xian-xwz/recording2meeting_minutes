# AGENTS.md

## Cursor Cloud specific instructions

### 项目概述

MinuteMaster AI（会议纪要大师）是一个基于 React + TypeScript + Vite 的 Web 应用，用于将音视频录音转换为结构化的会议纪要。后端使用 Vercel Serverless Functions，依赖阿里云 DashScope API 和 OSS 存储。

### 开发服务器

- **前端开发**：`npm run dev` — 启动 Vite 开发服务器（端口 3000），仅前端，API 路由通过 `vite-plugin-vercel-api` 部分支持
- **完整开发**：`npm run dev:vercel` — 启动 Vercel CLI 开发模式（需要 Vercel 登录），完整支持 `/api/*` 路由
- 云端环境中推荐使用 `npm run dev` 进行前端开发和测试，因为 `vercel dev` 需要交互式登录

### 构建与检查

- **构建**：`npm run build`
- **TypeScript 检查**：`npx tsc --noEmit` — 存在若干预存的类型错误（`import.meta.env`、Chromium API 类型等），不影响 Vite 构建
- **无 ESLint 配置**：项目未配置 ESLint

### 注意事项

- 包管理器使用 `npm`（有 `package-lock.json`）
- Node.js 18+ 必需
- 完整功能测试需要配置 `.env.local` 中的 API 密钥（`DASHSCOPE_API_KEY`、`VITE_DASHSCOPE_API_KEY`、OSS 相关密钥等），参见 `README.md` 中的环境变量说明
- Vite 开发服务器监听 `0.0.0.0:3000`（已在 `vite.config.ts` 中配置）
