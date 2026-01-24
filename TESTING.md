# 本地测试指南

## 📋 前置准备

### 1. 检查 Node.js 版本

确保已安装 Node.js 18+：

```bash
node --version
```

### 2. 安装依赖

```bash
npm install
```

### 3. 配置环境变量

确保 `.env.local` 文件包含以下内容：

```bash
# DashScope API Key（前端使用）
VITE_DASHSCOPE_API_KEY=sk-xxxxxxxxxxxxx

# DashScope API Key（后端 API 使用）
DASHSCOPE_API_KEY=sk-xxxxxxxxxxxxx

# Vercel Blob Storage Token（长音频必需）
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_xxxxxxxxxxxxx
```

**注意**：你的 `.env.local` 文件已经配置好了，可以直接使用。

---

## 🚀 启动开发服务器

### 方式 1：使用 Vercel CLI（推荐，支持完整 API 路由）

这是**推荐方式**，可以完整测试所有功能，包括 API 路由。

#### 步骤：

1. **安装 Vercel CLI**（两种方式，选择其一）：

   **方式 A：使用 npx（推荐，无需全局安装）**：
   ```bash
   # 直接运行，无需安装
   npm run dev:vercel
   ```
   或者：
   ```bash
   npx vercel dev
   ```

   **方式 B：本地安装到项目（如果 npx 太慢）**：
   ```bash
   npm install vercel --save-dev
   npm run dev:vercel
   ```

   **方式 C：全局安装（需要管理员权限）**：
   ```bash
   # 以管理员身份运行 PowerShell，然后执行：
   npm install -g vercel
   ```

2. **启动开发服务器**：
   ```bash
   npm run dev:vercel
   ```

3. **首次运行 - 登录 Vercel**：
   - Vercel CLI 会提示你登录（如果没有登录）
   - 终端会显示一个登录 URL 和用户代码（如 `PKGD-XGBB`）
   - **按 [ENTER] 键**，会自动打开浏览器
   - 或者在浏览器中访问显示的 URL，输入用户代码
   - 完成登录后，终端会自动继续
   - 选择项目设置（可以直接按回车使用默认值）
   - 服务器会在 `http://localhost:3000` 启动

4. **访问应用**：
   打开浏览器访问：`http://localhost:3000`

#### 优点：
- ✅ 完整支持所有 API 路由（`/api/*`）
- ✅ 支持大文件上传（客户端直传）
- ✅ 与生产环境最接近
- ✅ 自动使用 Vercel Blob Storage

---

### 方式 2：使用 Vite 开发服务器（仅前端）

如果只想快速测试前端界面，可以使用这种方式。

#### 步骤：

1. **启动开发服务器**：
   ```bash
   npm run dev
   ```

2. **访问应用**：
   打开浏览器访问：`http://localhost:3000`

#### 限制：
- ⚠️ API 路由可能有限制（通过 `vite-plugin-vercel-api` 支持，但可能不完整）
- ⚠️ 大文件上传可能遇到 "request entity too large" 错误
- ⚠️ 某些功能可能无法正常工作

---

## 🧪 测试功能

### 测试 1：短音频转录（≤7MB）

1. **准备测试文件**：
   - 准备一个小于 7MB 的音频文件（MP3、WAV、M4A 等格式）
   - 建议：录制 1-2 分钟的音频

2. **测试步骤**：
   - 打开 `http://localhost:3000`
   - 点击上传区域或拖拽音频文件
   - 选择语言（中文/英文）
   - 等待转录完成（应该很快，几秒内）
   - 检查转录文本是否正确

3. **预期结果**：
   - ✅ 文件上传成功
   - ✅ 显示"正在转写中..."
   - ✅ 几秒内返回转录文本
   - ✅ 可以编辑转录文本

### 测试 2：长音频转录（>7MB）

1. **准备测试文件**：
   - 准备一个大于 7MB 的音频文件
   - 建议：10-20MB 的音频文件

2. **测试步骤**：
   - 打开 `http://localhost:3000`
   - 上传大音频文件
   - 选择语言
   - 观察上传进度（客户端直传）
   - 等待任务提交（显示 task_id）
   - 观察轮询状态（每 3 秒更新一次）
   - 等待转录完成

3. **预期结果**：
   - ✅ 文件直接上传到 Vercel Blob（不经过 Function）
   - ✅ 显示"任务已提交，正在转写中..."
   - ✅ 每 3 秒更新一次状态
   - ✅ 最终返回完整转录文本

4. **检查浏览器控制台**：
   - 打开开发者工具（F12）
   - 查看 Network 标签
   - 应该看到：
     - OSS 上传请求（直接到阿里云 OSS）
     - `POST /api/transcribe-submit` - 提交任务
     - `GET /api/transcribe-status?task_id=xxx` - 轮询状态（多次）

### 测试 3：生成会议纪要

1. **前提**：
   - 完成音频转录（测试 1 或 2）

2. **测试步骤**：
   - 在转录文本页面，检查并编辑文本（可选）
   - 点击"生成会议纪要"按钮
   - 等待生成完成（可能需要 10-30 秒）

3. **预期结果**：
   - ✅ 显示"正在生成会议纪要..."
   - ✅ 返回格式化的 HTML 会议纪要
   - ✅ 包含：会议主题、参会人员、讨论要点、行动项等

4. **检查浏览器控制台**：
   - 应该看到：`POST /api/generate-minutes`

---

## 🔍 调试技巧

### 1. 查看浏览器控制台

打开开发者工具（F12），查看：
- **Console**：查看 JavaScript 错误和日志
- **Network**：查看 API 请求和响应

### 2. 查看服务器日志

如果使用 `vercel dev`：
- 终端会显示所有 API 请求的日志
- 可以看到请求参数和响应状态

### 3. 测试 API 端点

可以直接测试 API 端点：

```bash
# 测试提交转录任务（需要先上传文件到 OSS 获得 file_url）
curl -X POST http://localhost:3000/api/transcribe-submit \
  -H "Content-Type: application/json" \
  -d '{"file_url":"https://creatabuk.oss-cn-hongkong.aliyuncs.com/audio.mp3", "language":"zh-CN"}'

# 测试查询任务状态
curl http://localhost:3000/api/transcribe-status?task_id=xxx
```

### 4. 检查环境变量

确保环境变量正确加载：

```bash
# 在 Node.js 中测试（创建 test-env.mjs）
node -e "import('dotenv').then(d=>{d.config({path:'.env.local'}); console.log('DASHSCOPE_API_KEY:', process.env.DASHSCOPE_API_KEY?.substring(0,10)+'...')})"
```

---

## ⚠️ 常见问题

### 问题 0：无法全局安装 Vercel CLI（权限错误）

**错误**：`EPERM: operation not permitted` 或 `Error: EPERM`

**解决方案**：
- **推荐**：使用 `npm run dev:vercel`，它会自动使用 `npx vercel dev`，无需全局安装
- **或**：将 vercel 安装到项目本地：
  ```bash
  npm install vercel --save-dev
  npm run dev:vercel
  ```
- **或**：以管理员身份运行 PowerShell，然后执行 `npm install -g vercel`

### 问题 1：端口被占用

**错误**：`Port 3000 is already in use`

**解决方案**：
```bash
# 方式 1：使用其他端口
vercel dev -p 3001

# 方式 2：关闭占用端口的进程（Windows）
netstat -ano | findstr :3000
taskkill /PID <PID> /F
```

### 问题 2：API 路由 404

**原因**：使用 `npm run dev` 时，API 路由可能不工作

**解决方案**：使用 `vercel dev` 或 `npm run dev:vercel`

### 问题 3：大文件上传失败

**错误**：`request entity too large`

**解决方案**：
- 确保使用 `vercel dev`（不是 `npm run dev`）
- 检查 `.env.local` 中的 `BLOB_READ_WRITE_TOKEN` 是否正确
- 检查浏览器控制台，确认使用的是客户端直传

### 问题 4：环境变量未加载

**原因**：`.env.local` 文件格式错误或路径不对

**解决方案**：
- 确保文件在项目根目录
- 确保文件名为 `.env.local`（不是 `.env`）
- 确保格式为 `KEY=VALUE`（不要有多余空格）

### 问题 5：Vercel CLI 需要登录

**现象**：终端显示 `No existing credentials found. Please log in:`

**解决方案**：
1. **按 [ENTER] 键**，会自动打开浏览器进行登录
2. 或者在浏览器中访问显示的 URL（如 `https://vercel.com/oauth/device?user_code=PKGD-XGBB`）
3. 输入终端中显示的用户代码（如 `PKGD-XGBB`）
4. 完成登录后，终端会自动继续启动服务器
5. **注意**：登录信息会保存，下次运行不需要再次登录

### 问题 6：DashScope API 调用失败

**错误**：`401 Unauthorized` 或 `403 Forbidden`

**解决方案**：
- 检查 `.env.local` 中的 API Key 是否正确
- 运行测试脚本验证：`node test-env.mjs`（如果存在）

---

## 📝 测试清单

在部署前，确保以下功能都测试通过：

- [ ] 短音频（≤7MB）上传和转录
- [ ] 长音频（>7MB）上传和转录
- [ ] 转录文本编辑
- [ ] 会议纪要生成
- [ ] 错误处理（无效文件、网络错误等）
- [ ] 不同语言支持（中文、英文）
- [ ] 浏览器兼容性（Chrome、Firefox、Edge）

---

## 🎯 快速开始命令

```bash
# 1. 安装依赖
npm install

# 2. 启动开发服务器（使用 npx，无需全局安装）
npm run dev:vercel

# 3. 打开浏览器
# http://localhost:3000
```

**注意**：如果遇到权限问题无法全局安装 Vercel CLI，`npm run dev:vercel` 会自动使用 `npx vercel dev`，无需全局安装。

---

## 📚 相关文档

- [WORKFLOW.md](./WORKFLOW.md) - 详细技术文档
- [README.md](./README.md) - 项目说明
