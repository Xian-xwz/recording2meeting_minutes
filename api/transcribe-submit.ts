import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDashScopeApiKey } from './utils.js';

// ✅ 核心修改 1: 切换到专门的 Task (任务) 接口，这个接口强制异步，不再使用 services 接口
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

/**
 * 提交转录任务 API (修复版)
 * * 修复点:
 * 1. URL 变更为 /api/v1/tasks
 * 2. 移除 X-DashScope-Async Header (Task 接口不需要)
 * 3. 请求 Body 增加 task: 'asr' 字段
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const apiKey = getDashScopeApiKey();
    const { file_url, language } = req.body;

    if (!file_url) {
      return res.status(400).json({ error: '缺少 file_url 参数' });
    }

    const langCode = getLanguageCode(language || 'zh-CN');

    // ✅ 核心修改 2: 构建 Task 接口专用的请求体
    const requestBody = {
      model: 'paraformer-v2',
      task: 'asr', // 显式声明任务类型
      input: {
        file_urls: [file_url]
      },
      parameters: {
        diarization_enabled: true, // 开启说话人分离
        language_hints: [langCode]
      }
    };
    
    console.log('正在提交异步任务到 Task API:', {
      url: DASHSCOPE_TASK_API_URL,
      model: requestBody.model
    });
    
    const response = await fetch(DASHSCOPE_TASK_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
        // ✅ 注意: 这里不再需要 'X-DashScope-Async': 'enable'，因为 /tasks 接口本身就是异步的
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error('Task API 提交失败:', {
        status: response.status,
        error: errorData
      });
      
      return res.status(response.status).json({
        error: '提交转录任务失败',
        message: errorData.message || errorData.error?.message || 'API 请求被拒绝',
        details: errorData
      });
    }

    const data = await response.json();
    
    // ✅ Task API 的返回结构里，task_id 同样在 output 下
    const taskId = data.output?.task_id;

    if (!taskId) {
      return res.status(500).json({
        error: '未获取到 task_id',
        message: 'DashScope Task API 返回数据异常',
        rawResponse: data
      });
    }

    // 成功拿到号码牌 (task_id)
    return res.status(200).json({
      task_id: taskId,
      message: '任务提交成功'
    });

  } catch (error: any) {
    console.error('API Handler 错误:', error);
    return res.status(500).json({
      error: '服务器内部错误',
      message: error.message
    });
  }
}