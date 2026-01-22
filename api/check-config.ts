import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDashScopeApiKey } from './utils.js';

/**
 * 检查配置 API
 * 用于前端检查后端环境变量是否配置正确
 * 
 * 请求: GET /api/check-config
 * 响应: { 
 *   dashscopeKey: boolean,
 *   blobToken: boolean,
 *   message: string
 * }
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // 检查 DashScope API Key
    let dashscopeKeyOk = false;
    let dashscopeKeyMessage = '';
    try {
      const apiKey = getDashScopeApiKey();
      dashscopeKeyOk = !!apiKey && apiKey.length > 0;
      dashscopeKeyMessage = dashscopeKeyOk 
        ? 'DashScope API Key 已配置'
        : 'DashScope API Key 未配置';
    } catch (error: any) {
      dashscopeKeyMessage = 'DashScope API Key 未配置';
    }

    // 检查 Blob Token
    let blobTokenOk = false;
    let blobTokenMessage = '';
    try {
      let blobToken = process.env.BLOB_READ_WRITE_TOKEN;
      if (blobToken) {
        // 移除引号
        blobToken = blobToken.replace(/^["']|["']$/g, '');
      }
      blobTokenOk = !!blobToken && blobToken.length > 0;
      blobTokenMessage = blobTokenOk
        ? 'Vercel Blob Token 已配置'
        : 'Vercel Blob Token 未配置（长音频功能可能不可用）';
    } catch (error: any) {
      blobTokenMessage = 'Vercel Blob Token 未配置';
    }

    const allOk = dashscopeKeyOk && blobTokenOk;
    const message = allOk 
      ? '所有配置正常'
      : `${dashscopeKeyOk ? '' : 'DashScope API Key 未配置。'} ${blobTokenOk ? '' : 'Blob Token 未配置（长音频功能可能不可用）。'}`.trim();

    return res.status(200).json({
      dashscopeKey: dashscopeKeyOk,
      blobToken: blobTokenOk,
      message: message,
      details: {
        dashscopeKey: dashscopeKeyMessage,
        blobToken: blobTokenMessage
      }
    });

  } catch (error: any) {
    console.error('检查配置错误:', error);
    return res.status(500).json({
      dashscopeKey: false,
      blobToken: false,
      message: `检查配置失败: ${error.message || '未知错误'}`,
      details: {
        dashscopeKey: '检查失败',
        blobToken: '检查失败'
      }
    });
  }
}
