<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/1WYsT6P6fxdH9anJT7wzya5yg5Kmc3C17

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   ```bash
   npm install
   ```

2. Set environment variables in `.env.local`:
   ```bash
   # DashScope API Key (用于音频转录和生成会议纪要)
   VITE_DASHSCOPE_API_KEY=your_dashscope_api_key_here
   
   # 后端 API 使用的 API Key（与上面相同）
   DASHSCOPE_API_KEY=your_dashscope_api_key_here
   
   # Vercel Blob Storage Token（长音频必需，从 Vercel 项目设置获取）
   BLOB_READ_WRITE_TOKEN=your_blob_token_here
   ```

3. Run the app:
   
   **推荐方式（支持 API 路由）：**
   ```bash
   # 安装 Vercel CLI（如果还没安装）
   npm install -g vercel
   
   # 使用 Vercel 开发模式（会同时运行前端和 API 路由）
   npm run dev:vercel
   # 或者直接运行
   vercel dev
   ```
   
   **或者使用 Vite 开发模式（仅前端，API 路由可能有限制）：**
   ```bash
   npm run dev
   ```
   
   > **注意**：如果使用 `npm run dev` 遇到 "request entity too large" 错误，请使用 `vercel dev` 模式。

## 部署到 Vercel

1. 在 Vercel 项目设置中添加环境变量：
   - `VITE_DASHSCOPE_API_KEY`: 你的 DashScope API Key（前端使用）
   - `DASHSCOPE_API_KEY`: 后端 API 使用的 API Key（与 VITE_DASHSCOPE_API_KEY 相同）

2. （可选）配置 Vercel Blob Storage 以支持长音频转录：
   - 在 Vercel 项目中启用 Blob Storage
   - 添加 `BLOB_READ_WRITE_TOKEN` 环境变量

## 功能说明

- **音频转录**：使用 DashScope 模型
  - **短音频**（≤7MB）：使用 `qwen3-asr-flash` 模型，快速响应
  - **长音频**（>7MB，最大 500MB）：使用 `paraformer-v2` 异步任务 API
    - 文件上传到 Vercel Blob Storage
    - 支持 40 分钟以上的长录音
    - 自动轮询任务状态

- **会议纪要生成**：使用 DashScope Qwen-Max 模型，将转录文本转换为结构化的 HTML 格式会议纪要

## 配置 Vercel Blob Storage（长音频必需）

要支持长音频转录（>7MB），需要配置 Vercel Blob Storage：

1. **在 Vercel 项目中启用 Blob Storage**：
   - 进入 Vercel 项目设置
   - 找到 "Storage" 部分
   - 启用 "Blob Storage"

2. **添加环境变量**：
   - `BLOB_READ_WRITE_TOKEN`：Vercel 会自动生成，在项目设置中查看

3. **本地开发**：
   - 如果使用 `vercel dev`，会自动使用 Vercel 的 Blob Storage
   - 如果使用 `npm run dev`，需要在 `.env.local` 中添加 `BLOB_READ_WRITE_TOKEN`
