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
  - **短音频**（≤7MB）：使用 `qwen3-asr-flash` 模型，同步返回，快速响应
  - **长音频**（>7MB，最大 2GB，时长 12 小时以内）：使用 `paraformer-v2` 异步任务 API
    - **客户端直传**：浏览器直接将文件上传到 Vercel Blob（绕过 4.5MB 限制）
    - 提交异步转录任务，立即返回 `task_id`
    - 前端轮询任务状态（每 3 秒，最多 20 分钟），直到完成
    - 支持 1 小时以上的长录音（处理速度数百倍加速）

- **视频处理**：支持视频文件上传并提取音频
  - **支持格式**：MP4、MOV、AVI、MKV 等常见视频格式
  - **音频提取**：使用 FFmpeg 从视频中提取音频轨道
  - **处理流程**：视频 → 提取音频 → 按音频转录流程处理
  - **文件大小**：建议 <100MB（受 Vercel Function 执行时间限制）
  - **支持时长**：支持 1 小时左右的视频文件

- **会议纪要生成**：使用 DashScope Qwen-Max 模型（通过 `openai` npm 包），将转录文本转换为结构化的 HTML 格式会议纪要
  - 查询状态和生成纪要分离为独立 API，避免超时风险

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
   - **注意**：本方案使用客户端直传，不依赖 `onUploadCompleted` webhook，本地开发时不需要 ngrok

## 技术架构

### 工作流程

1. **文件上传**：
   - 小文件（≤7MB）：Base64 编码，通过 `/api/transcribe` 同步返回
   - 大文件（>7MB）：客户端直传到 Vercel Blob，获得 `file_url`

2. **转录任务**：
   - 小文件：直接调用 DashScope API，同步返回转录结果
   - 大文件：提交异步任务到 `/api/transcribe-submit`，立即返回 `task_id`

3. **状态轮询**：
   - 前端每 3 秒查询 `/api/transcribe-status?task_id=xxx`
   - 后端下载并解析 `transcription_url` JSON，返回纯文本 `transcript`

4. **生成纪要**：
   - 用户确认转录文本后，调用 `/api/generate-minutes`
   - 使用 `openai` npm 包调用 Qwen-max 模型

### API 路由

- `POST /api/extract-audio` - 从视频中提取音频（视频文件）
- `POST /api/transcribe` - 短音频转录（≤7MB，同步）
- `POST /api/transcribe-submit` - 提交长音频转录任务（>7MB，异步）
- `GET /api/transcribe-status` - 查询转录任务状态
- `POST /api/generate-minutes` - 生成会议纪要
- `POST /api/blob-upload-handler` - 客户端直传 token 生成

### 依赖说明

- `@vercel/blob` - 客户端直传 SDK
- `ffmpeg-static` - FFmpeg 二进制文件（用于音频提取）
- `fluent-ffmpeg` - FFmpeg Node.js 封装库
- `openai` - 调用 Qwen-max 模型（OpenAI 兼容接口）
- `@vercel/node` - Vercel Functions 类型定义

详细技术文档请参考 [WORKFLOW.md](./WORKFLOW.md)
