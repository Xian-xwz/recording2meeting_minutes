import type { VercelRequest, VercelResponse } from '@vercel/node';
import { put } from '@vercel/blob';
import * as busboy from 'busboy';

// DashScope API 配置
const DASHSCOPE_ASYNC_API_URL = "https://dashscope.aliyuncs.com/api/v1/services/audio/asr/transcription";
const DASHSCOPE_TASK_API_URL = "https://dashscope.aliyuncs.com/api/v1/tasks";

// 语言代码映射
const getLanguageCode = (language: string): string => {
  const map: Record<string, string> = {
    'zh-CN': 'zh',
    'zh-TW': 'zh',
    'en': 'en'
  };
  return map[language] || 'zh';
};

// 轮询任务状态（内部使用）
async function pollTaskStatus(taskId: string, apiKey: string): Promise<any> {
  const maxAttempts = 120; // 最多轮询 120 次（约 4 分钟）
  const pollInterval = 2000; // 每 2 秒轮询一次

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const response = await fetch(`${DASHSCOPE_TASK_API_URL}/${taskId}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`查询任务状态失败: ${response.status}`);
    }

    const data = await response.json();
    const taskStatus = data.output?.task_status;

    if (taskStatus === 'SUCCEEDED') {
      return data.output;
    } else if (taskStatus === 'FAILED') {
      throw new Error(`任务失败: ${data.output?.message || '未知错误'}`);
    } else if (taskStatus === 'PENDING' || taskStatus === 'RUNNING') {
      // 继续轮询
      await new Promise(resolve => setTimeout(resolve, pollInterval));
    } else {
      throw new Error(`未知的任务状态: ${taskStatus}`);
    }
  }

  throw new Error('任务超时，请稍后重试');
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  // 只允许 POST 请求
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const apiKey = process.env.DASHSCOPE_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'DASHSCOPE_API_KEY 未配置' });
    }

    // 检查是否有 BLOB_READ_WRITE_TOKEN（Vercel Blob 需要）
    const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
    if (!blobToken) {
      return res.status(500).json({ 
        error: 'BLOB_READ_WRITE_TOKEN 未配置',
        message: '请先在 Vercel 项目中启用 Blob Storage 并配置 BLOB_READ_WRITE_TOKEN 环境变量'
      });
    }

    // 解析 FormData（multipart/form-data）
    return new Promise((resolve) => {
      const bb = busboy.default({ headers: req.headers });
      let audioFile: Buffer | null = null;
      let fileName = 'audio.mp3';
      let mimeType = 'audio/mpeg';
      let language = 'zh';

      bb.on('file', (name, file, info) => {
        if (name === 'audio') {
          const chunks: Buffer[] = [];
          fileName = info.filename || fileName;
          mimeType = info.mimeType || mimeType;
          
          file.on('data', (chunk) => {
            chunks.push(chunk);
          });
          
          file.on('end', () => {
            audioFile = Buffer.concat(chunks);
          });
        }
      });

      bb.on('field', (name, value) => {
        if (name === 'language') {
          language = value;
        }
      });

      bb.on('finish', async () => {
        try {
          if (!audioFile) {
            return resolve(res.status(400).json({ error: '未找到音频文件' }));
          }

          // 上传文件到 Vercel Blob Storage
          const blob = await put(fileName, audioFile, {
            access: 'public',
            token: blobToken,
            contentType: mimeType,
          });

          const fileUrl = blob.url;
          const langCode = getLanguageCode(language);

          // 提交异步任务到 DashScope
          const taskResponse = await fetch(DASHSCOPE_ASYNC_API_URL, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'X-DashScope-Async': 'enable',
            },
            body: JSON.stringify({
              model: 'paraformer-v2',
              input: {
                file_urls: [fileUrl]
              },
              parameters: {
                language_hints: [langCode]
              }
            })
          });

          if (!taskResponse.ok) {
            const errorData = await taskResponse.json().catch(() => ({}));
            return resolve(res.status(taskResponse.status).json({ 
              error: '提交转录任务失败',
              message: errorData.message || errorData.error?.message || `HTTP ${taskResponse.status}`,
              details: errorData
            }));
          }

          const taskData = await taskResponse.json();
          const taskId = taskData.output?.task_id;

          if (!taskId) {
            return resolve(res.status(500).json({ 
              error: '未获取到任务 ID',
              message: 'DashScope API 未返回任务 ID',
              rawResponse: taskData
            }));
          }

          // 返回任务 ID，让前端轮询
          return resolve(res.status(200).json({ 
            taskId: taskId,
            message: '转录任务已提交，正在处理中...'
          }));

        } catch (error: any) {
          console.error('处理文件上传错误:', error);
          return resolve(res.status(500).json({ 
            error: '处理失败',
            message: error.message || '未知错误'
          }));
        }
      });

      bb.on('error', (err) => {
        console.error('busboy 错误:', err);
        return resolve(res.status(400).json({ 
          error: '文件解析失败',
          message: err.message
        }));
      });

      // 将请求流传递给 busboy
      req.pipe(bb);
    });

  } catch (error: any) {
    console.error('长音频转录错误:', error);
    return res.status(500).json({ 
      error: '转录失败',
      message: error.message || '未知错误'
    });
  }
}
