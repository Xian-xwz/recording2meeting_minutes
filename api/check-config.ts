import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDashScopeApiKey } from './utils.js';

/**
 * 检查配置 API
 * 用于前端检查后端环境变量是否配置正确
 * 
 * 请求: GET /api/check-config
 * 响应: { 
 *   dashscopeKey: boolean,
 *   ossConfig: boolean,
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

    // 检查 OSS 配置
    let ossConfigOk = false;
    let ossConfigMessage = '';
    try {
      const ossAccessKeyId = process.env.OSS_ACCESS_KEY_ID;
      const ossAccessKeySecret = process.env.OSS_ACCESS_KEY_SECRET;
      const ossBucket = process.env.OSS_BUCKET_NAME || 'creatabuk';
      const ossRegion = process.env.OSS_REGION || 'oss-cn-hongkong';
      
      // 调试：输出环境变量检查信息
      console.log('OSS 配置检查:', {
        hasAccessKeyId: !!ossAccessKeyId,
        hasAccessKeySecret: !!ossAccessKeySecret,
        accessKeyIdLength: ossAccessKeyId?.length || 0,
        accessKeySecretLength: ossAccessKeySecret?.length || 0,
        bucket: ossBucket,
        region: ossRegion
      });
      
      if (ossAccessKeyId) {
        // 移除引号（如果 Vercel CLI 添加了引号）
        const cleanAccessKeyId = ossAccessKeyId.replace(/^["']|["']$/g, '');
        const cleanAccessKeySecret = ossAccessKeySecret?.replace(/^["']|["']$/g, '') || '';
        ossConfigOk = !!(cleanAccessKeyId && cleanAccessKeySecret);
      }
      
      ossConfigMessage = ossConfigOk
        ? `阿里云 OSS 已配置 (Bucket: ${ossBucket}, Region: ${ossRegion})`
        : '阿里云 OSS 配置缺失（长音频功能可能不可用）';
    } catch (error: any) {
      console.error('OSS 配置检查错误:', error);
      ossConfigMessage = '阿里云 OSS 配置检查失败';
    }

    const allOk = dashscopeKeyOk && ossConfigOk;
    const message = allOk 
      ? '所有配置正常'
      : `${dashscopeKeyOk ? '' : 'DashScope API Key 未配置。'} ${ossConfigOk ? '' : 'OSS 配置未配置（长音频功能可能不可用）。'}`.trim();

    return res.status(200).json({
      dashscopeKey: dashscopeKeyOk,
      ossConfig: ossConfigOk,
      message: message,
      details: {
        dashscopeKey: dashscopeKeyMessage,
        ossConfig: ossConfigMessage
      }
    });

  } catch (error: any) {
    console.error('检查配置错误:', error);
    return res.status(500).json({
      dashscopeKey: false,
      ossConfig: false,
      message: `检查配置失败: ${error.message || '未知错误'}`,
      details: {
        dashscopeKey: '检查失败',
        ossConfig: '检查失败'
      }
    });
  }
}
