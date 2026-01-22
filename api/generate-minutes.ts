import type { VercelRequest, VercelResponse } from '@vercel/node';
import OpenAI from 'openai';
import { PROMPTS } from '../constants.js';
import { getDashScopeApiKey } from './utils.js';

/**
 * 生成会议纪要 API
 * 依据: OpenAI 兼容接口，使用 openai npm 包
 * 
 * 职责: 接收转录文本，调用 Qwen-max 生成会议纪要
 * 
 * 请求: POST /api/generate-minutes
 * Body: { transcript: string, language: string }
 * 
 * 响应: { minutes: string }
 * 
 * 配置:
 * - baseURL: https://dashscope.aliyuncs.com/compatible-mode/v1
 * - 模型: qwen-max
 * - 无需特殊 headers，openai 包会自动处理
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

    const { transcript, language } = req.body;

    if (!transcript) {
      return res.status(400).json({ error: '缺少 transcript 参数' });
    }

    // 获取对应语言的 prompt
    const prompts = PROMPTS[language as keyof typeof PROMPTS] || PROMPTS['zh-CN'];

    // 调试：打印发送给模型的提示词
    console.log('=== 会议纪要生成提示词 ===');
    console.log('System Prompt:', prompts.minutesSystem);
    console.log('User Prompt (前100字符):', (prompts.minutesUser + transcript).substring(0, 100) + '...');
    console.log('Transcript 长度:', transcript.length);
    console.log('完整 User Prompt 长度:', (prompts.minutesUser + transcript).length);
    console.log('========================');

    // 创建 OpenAI 客户端（使用 DashScope 的兼容接口）
    const client = new OpenAI({
      apiKey: apiKey,
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    });

    // 调用 Qwen-max 生成会议纪要
    const completion = await client.chat.completions.create({
      model: 'qwen-max',
      messages: [
        {
          role: 'system',
          content: prompts.minutesSystem
        },
        {
          role: 'user',
          content: prompts.minutesUser + transcript
        }
      ],
      temperature: 0.7,
    });

    // 提取生成的文本
    const minutes = completion.choices[0]?.message?.content;

    if (!minutes) {
      return res.status(500).json({
        error: '未生成会议纪要',
        message: 'API 返回了空结果'
      });
    }

    return res.status(200).json({ 
      minutes: minutes
    });

  } catch (error: any) {
    console.error('生成会议纪要错误:', error);
    
    // 处理 OpenAI SDK 的错误
    if (error instanceof OpenAI.APIError) {
      return res.status(error.status || 500).json({
        error: '生成会议纪要失败',
        message: error.message || 'API 错误',
        code: error.code
      });
    }

    return res.status(500).json({
      error: '生成失败',
      message: error.message || '未知错误'
    });
  }
}
