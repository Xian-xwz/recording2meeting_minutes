import type { VercelRequest, VercelResponse } from '@vercel/node';

// DashScope ASR 异步转录 API
const DASHSCOPE_ASYNC_API_URL = "https://dashscope.aliyuncs.com/api/v1/services/audio/asr/transcription";

// 语言代码映射
const getLanguageCode = (language: string): string => {
  const map: Record<string, string> = {
    'zh-CN': 'zh',
    'zh-TW': 'zh',
    'en': 'en'
  };
  return map[language] || 'zh';
};

/**
 * 提交转录任务 API
 * 依据: DashScope ASR REST API 文档
 * 
 * 职责: 接收 Blob URL，提交 DashScope 异步转录任务，立即返回 task_id
 * 
 * 请求: POST /api/transcribe-submit
 * Body: { file_url: string, language: string }
 * 
 * 响应: { task_id: string, message: string }
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const apiKey = process.env.DASHSCOPE_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'DASHSCOPE_API_KEY 未配置' });
    }

    const { file_url, language } = req.body;

    if (!file_url) {
      return res.status(400).json({ error: '缺少 file_url 参数' });
    }

    const langCode = getLanguageCode(language || 'zh-CN');

    // 调用 DashScope 异步转录 API
    // 注意: 不需要 X-DashScope-Async header，此端点设计即为异步
    const response = await fetch(DASHSCOPE_ASYNC_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'paraformer-v2', // 推荐: 阿里最稳的长语音模型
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
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return res.status(response.status).json({
        error: '提交转录任务失败',
        message: errorData.message || errorData.error?.message || `HTTP ${response.status}`,
        details: errorData
      });
    }

    const data = await response.json();
    const taskId = data.output?.task_id;

    if (!taskId) {
      return res.status(500).json({
        error: '未获取到 task_id',
        message: 'DashScope API 未返回 task_id',
        rawResponse: data
      });
    }

    // 立即返回 task_id（不等待转录完成）
    return res.status(200).json({
      task_id: taskId,
      message: '转录任务已提交，请使用 task_id 查询状态'
    });

  } catch (error: any) {
    console.error('提交转录任务错误:', error);
    return res.status(500).json({
      error: '提交失败',
      message: error.message || '未知错误'
    });
  }
}
