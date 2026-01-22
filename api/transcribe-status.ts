import type { VercelRequest, VercelResponse } from '@vercel/node';

const DASHSCOPE_TASK_API_URL = "https://dashscope.aliyuncs.com/api/v1/tasks";

/**
 * 查询转录任务状态 API
 * 依据: DashScope ASR REST API 文档
 * 
 * 职责: 查询任务状态，如果成功则下载并解析 transcription_url JSON
 * 
 * 请求: GET /api/transcribe-status?task_id=xxx
 * 
 * 响应:
 * - 处理中: { status: 'PENDING' | 'RUNNING', message: string }
 * - 成功: { status: 'SUCCEEDED', transcript: string }
 * - 失败: { status: 'FAILED', message: string }
 * 
 * 关键: transcription_url 的下载和解析在后端完成，避免前端 CORS 问题
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  // 只允许 GET 请求
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const apiKey = process.env.DASHSCOPE_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'DASHSCOPE_API_KEY 未配置' });
    }

    // 支持两种参数名: task_id 或 taskId（向后兼容）
    const taskId = (req.query.task_id || req.query.taskId) as string;
    if (!taskId) {
      return res.status(400).json({ error: '缺少 task_id 参数' });
    }

    // 查询任务状态 - 注意: 是 GET 请求，不是 POST
    const response = await fetch(`${DASHSCOPE_TASK_API_URL}/${taskId}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
      },
    });

    if (!response.ok) {
      return res.status(response.status).json({ 
        error: '查询任务状态失败',
        message: `HTTP ${response.status}`
      });
    }

    const data = await response.json();
    const output = data.output;
    const taskStatus = output?.task_status;

    // 如果任务完成，下载并解析 transcription_url JSON
    if (taskStatus === 'SUCCEEDED') {
      const transcriptionUrl = output.results?.[0]?.transcription_url;
      
      if (!transcriptionUrl) {
        return res.status(500).json({ 
          status: 'SUCCEEDED',
          error: '未找到 transcription_url',
          message: '任务完成但未找到转录结果 URL'
        });
      }

      try {
        // 后端 fetch 下载 JSON 文件
        const jsonResponse = await fetch(transcriptionUrl);
        
        if (!jsonResponse.ok) {
          throw new Error(`下载转录结果失败: ${jsonResponse.status}`);
        }

        const transcriptionData = await jsonResponse.json();
        
        // 解析 JSON，提取文本内容
        // 根据 DashScope 实际返回格式，可能是以下结构之一:
        // - transcriptionData.content
        // - transcriptionData.text
        // - transcriptionData.sentences[].text
        // - transcriptionData.results[].transcription
        
        let transcript = '';
        
        if (transcriptionData.content) {
          transcript = transcriptionData.content;
        } else if (transcriptionData.text) {
          transcript = transcriptionData.text;
        } else if (transcriptionData.sentences && Array.isArray(transcriptionData.sentences)) {
          transcript = transcriptionData.sentences
            .map((s: any) => s.text || s.content || '')
            .filter(Boolean)
            .join('\n');
        } else if (transcriptionData.results && Array.isArray(transcriptionData.results)) {
          transcript = transcriptionData.results
            .map((r: any) => r.transcription || r.text || r.content || '')
            .filter(Boolean)
            .join('\n');
        } else {
          // 如果格式未知，尝试提取所有文本字段
          console.warn('未知的转录结果格式，尝试提取文本:', transcriptionData);
          transcript = JSON.stringify(transcriptionData);
        }

        if (!transcript || transcript.trim().length === 0) {
          return res.status(500).json({ 
            status: 'SUCCEEDED',
            error: '未生成转录文本',
            message: '转录结果为空',
            rawData: transcriptionData
          });
        }

        return res.status(200).json({ 
          status: 'SUCCEEDED',
          transcript: transcript
        });
      } catch (downloadError: any) {
        console.error('下载 transcription_url 错误:', downloadError);
        return res.status(500).json({
          status: 'SUCCEEDED',
          error: '下载转录结果失败',
          message: downloadError.message || '未知错误'
        });
      }
    } else if (taskStatus === 'FAILED') {
      return res.status(200).json({ 
        status: 'FAILED',
        message: output?.message || '任务失败'
      });
    } else if (taskStatus === 'PENDING' || taskStatus === 'RUNNING') {
      return res.status(200).json({ 
        status: taskStatus,
        message: taskStatus === 'PENDING' ? '任务等待中...' : '任务处理中...'
      });
    } else {
      return res.status(200).json({ 
        status: taskStatus || 'UNKNOWN',
        message: '未知状态'
      });
    }

  } catch (error: any) {
    console.error('查询任务状态错误:', error);
    return res.status(500).json({ 
      error: '查询失败',
      message: error.message || '未知错误'
    });
  }
}
