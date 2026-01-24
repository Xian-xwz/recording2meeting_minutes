import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDashScopeApiKey } from './utils.js';

// DashScope ASR 异步转录 API（提交任务接口）
// 依据: 官方文档 - 提交任务使用 /api/v1/services/audio/asr/transcription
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
 * 职责: 接收 OSS URL，提交 DashScope 异步转录任务，立即返回 task_id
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
    const apiKey = getDashScopeApiKey();
    const { file_url, language } = req.body;

    if (!file_url) {
      return res.status(400).json({ error: '缺少 file_url 参数' });
    }

    const langCode = getLanguageCode(language || 'zh-CN');

    // 调用 DashScope 异步转录 API
    // 依据: 官方文档 - Paraformer-v2 支持说话人分离
    // 注意: 必须添加 X-DashScope-Async header
    const requestBody = {
      model: 'paraformer-v2', // 支持说话人分离的长音频异步模型（支持最长12小时）
      input: {
        file_urls: [file_url] // Paraformer 使用 file_urls（复数）
      },
      parameters: {
        channel_id: [0], // 指定音轨索引（默认第一个音轨）
        // 重要：说话人分离功能仅适用于单声道音频，多声道音频不支持
        // 如果音频是多声道的，即使设置 diarization_enabled: true 也不会生效
        diarization_enabled: true, // 启用自动说话人分离（区分不同说话人）
        // speaker_count: 2, // 可选：说话人数量参考值（2-100），辅助算法判断说话人数量
        language_hints: [langCode], // 指定语种以提升准确率（paraformer-v2 支持）
      }
    };
    
    // 调试：打印提交的参数（确认 diarization_enabled 已设置）
    console.log('提交转录任务参数:', {
      model: requestBody.model,
      diarization_enabled: requestBody.parameters.diarization_enabled,
      language_hints: requestBody.parameters.language_hints
    });
    
    // 🚨 重点：确保使用 POST 方法，并添加 X-DashScope-Async header
    const response = await fetch(DASHSCOPE_ASYNC_API_URL, {
      method: 'POST', // 必须是 POST，不能是 GET
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-DashScope-Async': 'enable', // 必需：启用异步模式
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error('提交转录任务失败:', {
        status: response.status,
        statusText: response.statusText,
        errorData: errorData,
        // 调试：如果返回的是任务列表，说明发送了 GET 请求
        isTaskList: errorData.total !== undefined && errorData.data !== undefined
      });
      
      // 特别处理：如果返回的是任务列表格式，说明发送了 GET 请求
      if (errorData.total !== undefined && errorData.data !== undefined) {
        return res.status(500).json({
          error: '提交转录任务失败',
          message: '检测到返回的是任务列表，可能发送了 GET 请求而不是 POST 请求',
          details: errorData,
          suggestion: '请检查 fetch 调用中的 method 参数是否正确设置为 POST'
        });
      }
      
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
    console.error('API Handler 错误:', error);
    return res.status(500).json({
      error: '服务器内部错误',
      message: error.message
    });
  }
}