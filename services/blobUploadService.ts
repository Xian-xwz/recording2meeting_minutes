import { upload, type PutBlobResult } from '@vercel/blob/client';

export interface UploadResult {
  blob: PutBlobResult;
  url: string;
}

/**
 * 客户端直传文件到 Vercel Blob
 * 依据: Vercel Blob Client Upload 文档
 * 
 * @param file 音频文件
 * @returns Blob URL
 * 
 * 流程:
 * 1. 使用 @vercel/blob/client 的 upload() 函数
 * 2. handleUploadUrl 指向 /api/blob-upload-handler
 * 3. 获得 blob.url
 * 4. 前端显式调用 POST /api/transcribe-submit，传递 file_url
 */
export const uploadAudioToBlob = async (file: File): Promise<UploadResult> => {
  try {
    // 文件大小检查：DashScope 支持最大 2GB，时长 12 小时以内
    const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024; // 2GB（与 DashScope 限制对齐）
    if (file.size > MAX_FILE_SIZE) {
      throw new Error(`文件过大，最大支持 ${MAX_FILE_SIZE / 1024 / 1024 / 1024}GB`);
    }

    // 使用客户端 SDK 直接上传
    const blob = await upload(file.name, file, {
      access: 'public', // 或 'private'，取决于是否需要公开访问
      handleUploadUrl: '/api/blob-upload-handler', // token 生成端点
    });

    return {
      blob,
      url: blob.url,
    };
  } catch (error: any) {
    console.error('Blob 上传错误:', error);
    throw new Error(`文件上传失败: ${error.message || '未知错误'}`);
  }
};
