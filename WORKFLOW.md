# 会议纪要生成工作流技术文档

## 架构概述

本系统采用 **"客户端直传 + 异步轮询 + 分离处理"** 模式，解决 Vercel Functions 4.5MB 请求体限制，并避免长时间等待导致的超时问题。

### 核心原则

1. **客户端直传 (Client Upload)**: 浏览器直接将文件上传到 Vercel Blob，绕过 Function 的 4.5MB 限制
2. **快速返回 (Fast Response)**: Function 只负责提交任务，立即返回 `task_id`，不等待结果
3. **前端轮询 (Client Polling)**: 前端定期查询任务状态，直到完成
4. **分离处理 (Separation)**: 查询状态和生成纪要分离为两个独立 API，避免超时风险
5. **异步处理 (Async Processing)**: 所有耗时操作（转录、生成纪要）都通过异步任务完成

### 设计依据

- **Vercel Blob Client Upload**: 依据 [Vercel Blob Client Upload 官方文档](https://vercel.com/docs/storage/vercel-blob/client-upload)
- **Vercel Functions 限制**: 依据 [Vercel Functions Limits](https://vercel.com/docs/functions/limitations)
- **DashScope ASR REST API**: 依据阿里云 DashScope 官方 API 文档
- **Qwen-max**: 使用 OpenAI 兼容接口，baseURL: `https://dashscope.aliyuncs.com/compatible-mode/v1`

---

## 工作流程

```
┌─────────────┐
│   用户上传   │
│  音频文件    │
└──────┬──────┘
       │
       ▼
┌─────────────────────────────────────┐
│  步骤 1: 客户端直传到 Vercel Blob    │
│  - 使用 @vercel/blob/client          │
│  - 文件不经过 Function               │
│  - 获得 file_url                     │
└──────┬──────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────┐
│  步骤 2: 提交转录任务                │
│  POST /api/transcribe-submit         │
│  - 接收 { file_url }                 │
│  - 调用 DashScope REST API           │
│  - 立即返回 { task_id }               │
└──────┬──────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────┐
│  步骤 3: 前端轮询任务状态            │
│  GET /api/transcribe-status?task_id │
│  - 每 3 秒查询一次                   │
│  - 后端下载 transcription_url JSON  │
│  - 返回 { status, transcript }       │
└──────┬──────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────┐
│  步骤 4: 用户确认后生成纪要          │
│  POST /api/generate-minutes          │
│  - 接收 { transcript }               │
│  - 调用 Qwen-max (openai npm)        │
│  - 返回 { minutes }                  │
└─────────────────────────────────────┘
```

### 流程说明

1. **文件上传**: 前端使用 `@vercel/blob/client` 直接上传到 Blob，获得 `file_url`
2. **提交任务**: 前端将 `file_url` 发送到后端，后端调用 DashScope 异步 API，立即返回 `task_id`
3. **轮询状态**: 前端每 3 秒查询一次任务状态，后端负责下载并解析 `transcription_url` 的 JSON，返回纯文本 `transcript`
4. **生成纪要**: 用户确认转录文本后，前端调用 Qwen-max API 生成会议纪要

**关键设计**: 步骤 3 和步骤 4 分离，避免在同一个 Function 中执行"查询 + 下载 + LLM 推理"，防止超时。

---

## 技术栈

| 组件 | 技术 | 说明 | 依据 |
|------|------|------|------|
| **前端上传** | `@vercel/blob/client` | 客户端直传 SDK | [Vercel Blob Client Upload](https://vercel.com/docs/storage/vercel-blob/client-upload) |
| **后端 API** | Vercel Functions (TypeScript) | Serverless 函数 | [Vercel Functions](https://vercel.com/docs/functions) |
| **语音识别** | DashScope REST API | Qwen ASR 模型（paraformer-v2） | DashScope 官方 API 文档 |
| **文本生成** | `openai` npm 包 | Qwen-max 模型 | OpenAI 兼容接口 |
| **存储** | Vercel Blob Storage | 临时文件存储 | [Vercel Blob](https://vercel.com/docs/storage/vercel-blob) |

---

## API 路由设计

### 1. POST /api/transcribe-submit

**职责**: 接收 Blob URL，提交 DashScope 异步转录任务

**请求**:
```json
{
  "file_url": "https://xxx.vercel-storage.com/audio.mp3",
  "language": "zh-CN"
}
```

**响应**:
```json
{
  "task_id": "a1b2c3d4-...",
  "message": "转录任务已提交"
}
```

**实现**: 调用 DashScope `POST /api/v1/services/audio/asr/transcription`

---

### 2. GET /api/transcribe-status

**职责**: 查询任务状态，如果成功则下载并解析 `transcription_url` JSON

**请求**: `GET /api/transcribe-status?task_id=xxx`

**响应（处理中）**:
```json
{
  "status": "RUNNING",
  "message": "任务处理中..."
}
```

**响应（成功）**:
```json
{
  "status": "SUCCEEDED",
  "transcript": "完整的转录文本..."
}
```

**实现**:
1. 调用 DashScope `GET /api/v1/tasks/{task_id}` 查询状态
2. 如果 `status === 'SUCCEEDED'`，从 `output.results[0].transcription_url` 获取 JSON URL
3. 后端 fetch 下载该 JSON 文件
4. 解析 JSON，提取 `content` 字段（或根据实际格式提取文本）
5. 返回纯文本 `transcript`

**关键**: `transcription_url` 的下载和解析在后端完成，避免前端 CORS 问题。

---

### 3. POST /api/generate-minutes

**职责**: 接收转录文本，调用 Qwen-max 生成会议纪要

**请求**:
```json
{
  "transcript": "完整的转录文本...",
  "language": "zh-CN"
}
```

**响应**:
```json
{
  "minutes": "HTML 格式的会议纪要..."
}
```

**实现**: 使用 `openai` npm 包，baseURL: `https://dashscope.aliyuncs.com/compatible-mode/v1`

---

## 详细实现

### 1. 客户端直传 (Client Upload)

#### 1.1 安装依赖

```bash
npm install @vercel/blob
```

#### 1.2 创建 Client Upload Handler API

**文件**: `api/blob-upload-handler.ts`

**依据**: [Vercel Blob Client Upload 文档](https://vercel.com/docs/storage/vercel-blob/client-upload)

**关键点**:
- 使用 `handleUpload` 处理 token 生成
- `onBeforeGenerateToken`: 限制允许的音频文件类型
- `onUploadCompleted`: 可选，本地开发时不工作（需要 ngrok）

**注意**: 本方案**不依赖** `onUploadCompleted` webhook，前端拿到 `url` 后显式调用后端。

#### 1.3 前端上传代码

**文件**: `services/blobUploadService.ts`

使用 `@vercel/blob/client` 的 `upload()` 函数，`handleUploadUrl` 指向 `/api/blob-upload-handler`。

**流程**:
1. 前端调用 `upload(file.name, file, { handleUploadUrl: '/api/blob-upload-handler' })`
2. 获得 `blob.url`
3. 前端显式调用 `POST /api/transcribe-submit`，传递 `file_url`

---

### 2. 提交转录任务 (Submit Transcription Task)

**文件**: `api/transcribe-submit.ts`

**依据**: DashScope ASR REST API 文档

**API 端点**: `POST https://dashscope.aliyuncs.com/api/v1/services/audio/asr/transcription`

**请求格式**:
```typescript
{
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    // 注意：不需要 X-DashScope-Async header
  },
  body: JSON.stringify({
    model: 'paraformer-v2',
    input: {
      file_urls: [file_url]
    },
    parameters: {
      transcription: {
        diarization_enabled: true, // 区分说话人
        // speaker_count: 2 // 可选，只有确定的情况才加
      }
    }
  })
}
```

**响应格式**:
```typescript
{
  output: {
    task_id: "a1b2c3d4-..."
  },
  request_id: "..."
}
```

**Function 逻辑**:
1. 接收 `{ file_url, language }`
2. 调用 DashScope API
3. 提取 `output.task_id`
4. 立即返回 `{ task_id }`（不等待转录完成）

---

### 3. 查询任务状态 (Query Task Status)

**文件**: `api/transcribe-status.ts`

**依据**: DashScope ASR REST API 文档

**API 端点**: `GET https://dashscope.aliyuncs.com/api/v1/tasks/{task_id}`

**注意**: 是 **GET** 请求，不是 POST。

**请求格式**:
```typescript
{
  method: 'GET',
  headers: {
    'Authorization': `Bearer ${apiKey}`
  }
}
```

**响应格式**:
```typescript
{
  output: {
    task_status: 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED',
    results: [
      {
        transcription_url: "https://oss-url/transcription.json" // 当 SUCCEEDED 时存在
      }
    ]
  }
}
```

**Function 逻辑**:
1. 接收 `task_id` 查询参数
2. 调用 DashScope API 查询状态
3. 如果 `task_status === 'SUCCEEDED'`:
   - 从 `output.results[0].transcription_url` 获取 JSON URL
   - **后端 fetch 下载该 JSON 文件**
   - 解析 JSON，提取文本内容（根据实际格式，可能是 `content` 字段或其他）
   - 返回 `{ status: 'SUCCEEDED', transcript: '...' }`
4. 如果 `task_status === 'PENDING' | 'RUNNING'`:
   - 返回 `{ status: '...', message: '...' }`
5. 如果 `task_status === 'FAILED'`:
   - 返回错误信息

**关键设计**: `transcription_url` 的下载和解析在后端完成，避免前端 CORS 问题，并封装实现细节。

---

### 4. 生成会议纪要 (Generate Meeting Minutes)

**文件**: `api/generate-minutes.ts`

**依据**: OpenAI 兼容接口，使用 `openai` npm 包

**配置**:
- baseURL: `https://dashscope.aliyuncs.com/compatible-mode/v1`
- API Key: 使用 `DASHSCOPE_API_KEY` 环境变量
- 模型: `qwen-max`
- **注意**: 无需特殊 headers，`openai` 包会自动处理

**Function 逻辑**:
1. 接收 `{ transcript, language }`
2. 使用 `openai` npm 包创建客户端
3. 调用 `client.chat.completions.create()`，传入 system prompt 和 user prompt
4. 返回生成的 HTML 格式会议纪要

**Prompt 配置**: 根据 `language` 选择对应的 prompt（简体中文、繁体中文、英文）

---

## 前端轮询策略

### 轮询参数

- **间隔**: 3 秒（3000ms）
- **上限**: 120 次（6 分钟）
  - 适用于 20-30 分钟的录音（转写时间约为音频时长的 1/5 到 1/3）
  - 对于 1 小时以上的录音，建议上限设为 300 次（15 分钟）
- **退避策略**: 线性轮询（不需要指数退避）
  - DashScope 查询接口 QPS 限制宽松，固定间隔实现最简单
- **进度显示**: DashScope 不返回百分比进度，前端显示 "正在转写中，请稍候..." 的 Loading 动画

### 前端实现

```typescript
const pollTranscriptionTask = async (taskId: string): Promise<string> => {
  const maxAttempts = 120; // 或根据文件大小动态调整
  const pollInterval = 3000; // 3 秒

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const response = await fetch(`/api/transcribe-status?task_id=${taskId}`);
    const data = await response.json();

    if (data.status === 'SUCCEEDED') {
      return data.transcript;
    } else if (data.status === 'FAILED') {
      throw new Error(data.message || '转录任务失败');
    } else if (data.status === 'PENDING' || data.status === 'RUNNING') {
      await new Promise(resolve => setTimeout(resolve, pollInterval));
    } else {
      throw new Error(`未知状态: ${data.status}`);
    }
  }

  throw new Error('转录任务超时');
};
```

---

## 现有代码迁移策略

### 保留的接口

- **`api/transcribe.ts`**: 保留，用于 ≤7MB 的短音频
  - 使用 Base64 或 FormData 提交
  - 同步返回转录结果
  - 作为快速通道，适用于小文件

### 重写的接口

- **`api/transcribe-long.ts` → `api/transcribe-submit.ts`**: 彻底重写
  - **旧逻辑**: 解析 FormData → 上传 Blob → 调用 API
  - **新逻辑**: 接收 `{ file_url }` → 调用 DashScope REST API → 返回 `{ task_id }`
  - 不再处理文件上传，只处理任务提交

### 新增的接口

- **`api/transcribe-status.ts`**: 新增或重写现有文件
  - 查询任务状态
  - 下载并解析 `transcription_url` JSON
  - 返回纯文本 `transcript`

- **`api/generate-minutes.ts`**: 新增
  - 接收 `{ transcript }`
  - 调用 Qwen-max（使用 `openai` npm 包）
  - 返回 `{ minutes }`

### 前端逻辑

- **文件 ≤7MB**: 走 `api/transcribe.ts`（同步，快速）
- **文件 >7MB**: 走新流程（Client Upload → `transcribe-submit` → 轮询 → `generate-minutes`）

---

## 环境变量配置

### 必需的环境变量

```bash
# DashScope API Key（用于 ASR 和 Qwen-max）
DASHSCOPE_API_KEY=sk-xxxxxxxxxxxxx

# Vercel Blob Token（在 Vercel 项目设置中自动生成）
BLOB_READ_WRITE_TOKEN=vercel_blob_xxxxxxxxxxxxx

# 前端使用的 API Key（可选，如果前端需要直接调用 DashScope）
VITE_DASHSCOPE_API_KEY=sk-xxxxxxxxxxxxx
```

### 本地开发配置

在 `.env.local` 中配置：

```bash
DASHSCOPE_API_KEY=your_dashscope_api_key
BLOB_READ_WRITE_TOKEN=your_blob_token
VITE_DASHSCOPE_API_KEY=your_dashscope_api_key
```

**注意**: 本方案不依赖 `onUploadCompleted` webhook，本地开发时不需要 ngrok。

---

## 错误处理

### 常见错误及解决方案

| 错误 | 原因 | 解决方案 |
|------|------|----------|
| `413 FUNCTION_PAYLOAD_TOO_LARGE` | 请求体超过 4.5MB | 使用客户端直传，不要通过 Function 上传文件 |
| `504 FUNCTION_INVOCATION_TIMEOUT` | Function 执行超时 | 确保查询状态和生成纪要分离，不要在同一个 Function 中执行 |
| `Blob upload failed` | Blob Token 无效 | 检查 `BLOB_READ_WRITE_TOKEN` 环境变量 |
| `task_id not found` | DashScope API 调用失败 | 检查 `DASHSCOPE_API_KEY` 和网络连接 |
| `transcription_url download failed` | JSON 文件下载失败 | 检查网络连接，重试下载 |
| `Polling timeout` | 轮询超时（>6分钟） | 增加 `maxAttempts` 或检查任务状态 |

### 错误处理策略

1. **网络错误**: 实现重试机制（最多 3 次）
2. **API 错误**: 返回明确的错误信息给前端
3. **超时错误**: 前端显示友好提示，允许用户重新提交
4. **JSON 解析错误**: 记录原始响应，返回错误信息

---

## 超时风险与优化

### 超时风险分析

| 操作 | 预计耗时 | Vercel 限制 | 风险 |
|------|----------|-------------|------|
| 提交任务 | <1秒 | - | 无 |
| 查询状态 | <1秒 | - | 无 |
| 下载 JSON | <2秒 | - | 无 |
| Qwen-max 推理 | 10-60秒 | Hobby: 10s, Pro: 60s | **高风险** |

### 优化方案

**方案 A（已采用）**: 分离查询和生成纪要
- `GET /api/transcribe-status`: 只负责查询和下载 JSON（<3秒）
- `POST /api/generate-minutes`: 单独处理 LLM 推理（可能 30-60秒）
- **优势**: 即使生成纪要超时，用户也能拿到转录文本

**方案 B（备选）**: 如果 Qwen-max 经常超时
- 前端轮询到 `transcript` 后，先显示给用户
- 用户确认后，点击"生成纪要"按钮，再调用 `POST /api/generate-minutes`
- **优势**: 用户可以选择是否生成纪要，避免不必要的超时

### 建议

- **Hobby 计划**: 必须使用方案 A，并考虑方案 B 的用户交互
- **Pro 计划**: 方案 A 通常足够，但如果处理超长文本（>5000 字），仍建议使用方案 B

---

## 性能优化建议

1. **轮询间隔**: 根据任务大小动态调整（短音频 2 秒，长音频 3-5 秒）
2. **超时设置**: 根据音频时长设置合理的 `maxAttempts`
3. **错误重试**: 实现指数退避重试机制（仅针对网络错误）
4. **进度显示**: 使用 Loading 动画和状态提示
5. **缓存策略**: 对已完成的转录结果进行缓存（可选，使用 Vercel KV 或数据库）

---

## 安全考虑

1. **文件类型验证**: 在 `onBeforeGenerateToken` 中限制允许的音频文件类型
2. **文件大小限制**: 前端和后端都进行大小检查（建议最大 500MB）
3. **用户认证**: 在生产环境中添加用户认证逻辑（可选）
4. **API Key 保护**: 永远不要在前端代码中暴露 API Key
5. **Blob 访问控制**: 根据需求设置 `access: 'public'` 或 `'private'`

---

## 测试清单

- [ ] 客户端直传小文件（< 4.5MB）
- [ ] 客户端直传大文件（> 4.5MB）
- [ ] 提交转录任务并获取 task_id
- [ ] 轮询任务状态直到完成
- [ ] 下载并解析 transcription_url JSON
- [ ] 生成会议纪要
- [ ] 错误处理（网络错误、API 错误、超时）
- [ ] 本地开发环境（不依赖 ngrok）
- [ ] 生产环境部署
- [ ] 超时场景测试（长文本生成纪要）

---

## 参考文档

- [Vercel Blob Client Upload](https://vercel.com/docs/storage/vercel-blob/client-upload)
- [Vercel Functions Limits](https://vercel.com/docs/functions/limitations)
- [DashScope ASR REST API](https://help.aliyun.com/zh/model-studio/developer-reference/api-details-9)
- [OpenAI SDK (npm)](https://www.npmjs.com/package/openai)

---

## 更新日志

- **2025-01-XX**: 初始版本，实现客户端直传 + 异步轮询 + 分离处理模式
- **架构决策**: 采用方案 A（分离查询和生成纪要），避免超时风险
- **技术选型**: TypeScript + fetch (DashScope) + openai npm (Qwen-max)
