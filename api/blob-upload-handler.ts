import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';

/**
 * Client Upload Handler API
 * 依据: Vercel Blob Client Upload 文档
 * 
 * 职责:
 * 1. 生成 token 供客户端直传使用
 * 2. 可选: 监听上传完成回调（本地开发时不工作）
 * 
 * 注意: 本方案不依赖 onUploadCompleted webhook，
 * 前端拿到 url 后显式调用后端 API
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = req.body as HandleUploadBody;

    const jsonResponse = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        // 可选: 在这里进行用户认证和授权
        // const userId = await authenticateUser(req);
        
        return {
          // 允许的音频和视频文件类型
          allowedContentTypes: [
            // 音频文件
            'audio/mpeg',
            'audio/mp3',
            'audio/wav',
            'audio/x-wav',
            'audio/m4a',
            'audio/x-m4a',
            'audio/mp4',
            'audio/ogg',
            'audio/webm',
            'audio/flac',
            'audio/aac',
            // 视频文件
            'video/mp4',
            'video/x-m4v',
            'video/quicktime', // MOV
            'video/avi',
            'video/x-msvideo', // AVI
            'video/x-matroska', // MKV
            'video/webm',
            'video/x-flv', // FLV
            'video/x-ms-wmv' // WMV
          ],
          // 添加随机后缀避免文件名冲突
          addRandomSuffix: true,
          // 可选: 自定义回调 URL（生产环境会自动计算）
          // callbackUrl: 'https://your-domain.com/api/blob-upload-callback',
          // 可选: 传递额外数据到 onUploadCompleted
          tokenPayload: JSON.stringify({
            // userId: userId,
            // language: clientPayload?.language,
          }),
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        // 文件上传完成后的回调（可选）
        // 注意: 本地开发时此回调不会触发，需要 ngrok
        // 本方案不依赖此回调，前端会显式调用后端 API
        
        console.log('文件上传完成:', {
          url: blob.url,
          contentType: blob.contentType,
          pathname: blob.pathname,
          tokenPayload: tokenPayload ? JSON.parse(tokenPayload) : null,
        });

        // 示例: 可以在这里自动触发转录任务（如果使用 webhook 方案）
        // await triggerTranscription(blob.url);
      },
    });

    return res.status(200).json(jsonResponse);
  } catch (error: any) {
    console.error('Blob upload handler 错误:', error);
    return res.status(400).json({
      error: '上传处理失败',
      message: error.message || '未知错误',
    });
  }
}
