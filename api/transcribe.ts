import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDashScopeApiKey } from './utils.js';
import OpenAI from 'openai';

// DashScope OpenAI 兼容接口
const DASHSCOPE_COMPATIBLE_API_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1";

// 语言代码映射
const getLanguageCode = (language: string): string => {
  const map: Record<string, string> = {
    'zh-CN': 'zh',
    'zh-TW': 'zh',
    'en': 'en'
  };
  return map[language] || 'zh';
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
    // 获取 API Key（会自动处理引号）
    const apiKey = getDashScopeApiKey();
    
    // 调试：检查环境变量是否加载
    console.log('环境变量检查:', {
      hasApiKey: !!apiKey,
      apiKeyPrefix: apiKey.substring(0, 10) + '...',
      apiKeyLength: apiKey.length
    });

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

    // 使用 OpenAI SDK 调用 DashScope OpenAI 兼容接口
    console.log('准备调用 DashScope API:', {
      url: DASHSCOPE_COMPATIBLE_API_URL,
      model: 'qwen3-asr-flash',
      language: langCode,
      audioDataLength: audioData.length,
      mimeType
    });

    const client = new OpenAI({
      apiKey: apiKey,
      baseURL: DASHSCOPE_COMPATIBLE_API_URL,
    });

    const completion = await client.chat.completions.create({
      model: 'qwen3-asr-flash',
      messages: [
        {
          role: 'system',
          content: [{ text: '' }]
        },
        {
          role: 'user',
          content: [
            {
              type: 'input_audio',
              input_audio: {
                data: dataUri
              }
            }
          ]
        }
      ],
      stream: false,
      extra_body: {
        asr_options: {
          language: langCode,
          enable_itn: true // 启用标点还原和口语数字转换
        }
      }
    });

    console.log('DashScope API 调用成功');

    // 提取转录文本
    // OpenAI 兼容接口返回格式：completion.choices[0].message.content (字符串)
    const text = completion.choices[0]?.message?.content;
    
    if (!text) {
      return res.status(500).json({ 
        error: '未生成转录文本',
        message: 'API 返回了空结果，请检查音频文件格式或重试。',
        rawResponse: completion
      });
    }

    return res.status(200).json({ transcript: text });

  } catch (error: any) {
    console.error('转录错误:', error);
    
    // 处理 OpenAI SDK 的错误
    if (error instanceof OpenAI.APIError) {
      return res.status(error.status || 500).json({ 
        error: 'DashScope API 请求失败',
        message: error.message || 'API 错误',
        code: error.code
      });
    }
    
    return res.status(500).json({ 
      error: '转录失败',
      message: error.message || '未知错误'
    });
  }
}
