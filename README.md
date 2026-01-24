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
   
   > **注意**：
   - 如果使用 `npm run dev` 遇到 "request entity too large" 错误，请使用 `vercel dev` 模式
   - 大文件（>7MB）会自动使用客户端直传，不会经过 Function，因此不会遇到 4.5MB 限制

## 部署到 Vercel

1. 在 Vercel 项目设置中添加环境变量：
   - `VITE_DASHSCOPE_API_KEY`: 你的 DashScope API Key（前端使用）
   - `DASHSCOPE_API_KEY`: 后端 API 使用的 API Key（与 VITE_DASHSCOPE_API_KEY 相同）

2. （可选）配置 Vercel Blob Storage 以支持长音频转录：
   - 在 Vercel 项目中启用 Blob Storage
   - 添加 `BLOB_READ_WRITE_TOKEN` 环境变量

## 功能说明

- **音频转录**：使用 DashScope 模型
  - **所有音频**（最大 2GB，时长 12 小时以内）：统一使用 `paraformer-v2` 异步任务 API
    - **客户端直传**：浏览器直接将文件上传到阿里云 OSS（绕过 4.5MB 限制）
    - 提交异步转录任务，立即返回 `task_id`
    - 前端轮询任务状态（每 3 秒，最多 20 分钟），直到完成
    - 支持说话人分离功能（自动区分不同说话人）
    - 支持 1 小时以上的长录音（处理速度数百倍加速）

- **视频处理**：支持视频文件上传并提取音频
  - **支持格式**：MP4、MOV、AVI、MKV 等常见视频格式
  - **音频提取**：使用 FFmpeg 从视频中提取音频轨道
  - **处理流程**：视频 → 提取音频 → 按音频转录流程处理
  - **文件大小**：建议 <100MB（受 Vercel Function 执行时间限制）
  - **支持时长**：支持 1 小时左右的视频文件

- **会议纪要生成**：使用 DashScope Qwen-Max 模型（通过 `openai` npm 包），将转录文本转换为结构化的 HTML 格式会议纪要
  - 查询状态和生成纪要分离为独立 API，避免超时风险

## 配置阿里云 OSS（必需）

所有音频文件都需要通过阿里云 OSS 上传，需要配置 OSS：

1. **在 Vercel 项目设置中添加环境变量**：
   - 前端变量（`VITE_*` 前缀）：`VITE_OSS_ACCESS_KEY_ID`、`VITE_OSS_ACCESS_KEY_SECRET`、`VITE_OSS_BUCKET_NAME`、`VITE_OSS_REGION`
   - 后端变量（无 `VITE_` 前缀）：`OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`、`OSS_BUCKET_NAME`、`OSS_REGION`

2. **在阿里云 OSS 控制台配置 CORS**：
   - 允许的来源：你的域名和 `http://localhost:3000`（开发环境）
   - 允许的方法：`PUT`、`POST`、`GET`、`HEAD`、`DELETE`
   - 允许的 Headers：`*` 或 `Content-Type`、`x-oss-*`

3. **安全建议**：
   - 生产环境建议使用 STS 临时凭证，避免长期 AccessKey 暴露

## 技术架构

### 工作流程

1. **文件上传**：
   - 所有文件：客户端直传到阿里云 OSS，获得 `file_url`

2. **转录任务**：
   - 所有文件：提交异步任务到 `/api/transcribe-submit`，立即返回 `task_id`

3. **状态轮询**：
   - 前端每 3 秒查询 `/api/transcribe-status?task_id=xxx`
   - 后端下载并解析 `transcription_url` JSON，返回纯文本 `transcript`

4. **生成纪要**：
   - 用户确认转录文本后，调用 `/api/generate-minutes`
   - 使用 `openai` npm 包调用 Qwen-max 模型

### API 路由

- `POST /api/extract-audio` - 从视频中提取音频（视频文件）
- `POST /api/transcribe-submit` - 提交音频转录任务（异步，支持所有音频文件）
- `GET /api/transcribe-status` - 查询转录任务状态
- `POST /api/generate-minutes` - 生成会议纪要
- `GET /api/check-config` - 检查配置状态

### 依赖说明

- `@vercel/blob` - 客户端直传 SDK
- `ffmpeg-static` - FFmpeg 二进制文件（用于音频提取）
- `fluent-ffmpeg` - FFmpeg Node.js 封装库
- `openai` - 调用 Qwen-max 模型（OpenAI 兼容接口）
- `@vercel/node` - Vercel Functions 类型定义

详细技术文档请参考 [WORKFLOW.md](./WORKFLOW.md)
