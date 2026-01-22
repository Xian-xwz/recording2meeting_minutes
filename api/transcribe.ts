import type { VercelRequest, VercelResponse } from '@vercel/node';

// DashScope API 配置
const DASHSCOPE_MULTIMODAL_API_URL = "https://dashscope.aliyuncs.com/api/v1/services/audio/asr/multimodal";

// 语言代码映射
const getLanguageCode = (language: string): string => {
  const map: Record<string, string> = {
    'zh-CN': 'zh',
    'zh-TW': 'zh',
    'en': 'en'
  };
  return map[language] || 'zh';
};

// 根据语言获取转录提示词
const getTranscribePrompt = (language: string): string => {
  const prompts: Record<string, string> = {
    'zh': '请准确地将此音频文件转录为简体中文。',
    'zh-CN': '请准确地将此音频文件转录为简体中文。',
    'zh-TW': '請準確地將此音頻文件轉錄為繁體中文。',
    'en': 'Please transcribe this audio file accurately in English.'
  };
  return prompts[language] || prompts['zh'];
};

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

    // 获取请求数据（JSON 格式，包含 base64 数据和元信息）
    const { audioData, mimeType, fileName, language, isShort } = req.body;
    
    if (!audioData) {
      return res.status(400).json({ error: '未找到音频数据' });
    }

    // 将 Base64 数据转换为 Data URI
    const dataUri = audioData.startsWith('data:') 
      ? audioData 
      : `data:${mimeType || 'audio/mpeg'};base64,${audioData}`;

    const langCode = getLanguageCode(language);
    const transcribePrompt = getTranscribePrompt(language);

    // 调用 DashScope MultiModalConversation API
    const response = await fetch(DASHSCOPE_MULTIMODAL_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'qwen3-asr-flash',
        messages: [
          {
            role: 'system',
            content: [{ text: '' }]
          },
          {
            role: 'user',
            content: [
              { audio: dataUri },
              { text: transcribePrompt }
            ]
          }
        ],
        result_format: 'message',
        asr_options: {
          enable_lid: true, // 启用语言识别
          enable_itn: true, // 启用标点还原和口语数字转换
          language: langCode
        },
        stream: false
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return res.status(response.status).json({ 
        error: 'DashScope API 请求失败',
        message: errorData.message || errorData.error?.message || `HTTP ${response.status}`,
        details: errorData
      });
    }

    const data = await response.json();
    
    // 提取转录文本
    const text = data.output?.choices?.[0]?.message?.content?.[0]?.text;
    
    if (!text) {
      return res.status(500).json({ 
        error: '未生成转录文本',
        message: 'API 返回了空结果，请检查音频文件格式或重试。',
        rawResponse: data
      });
    }

    return res.status(200).json({ transcript: text });

  } catch (error: any) {
    console.error('转录错误:', error);
    return res.status(500).json({ 
      error: '转录失败',
      message: error.message || '未知错误'
    });
  }
}
