import OSS from 'ali-oss';

export interface UploadResult {
  url: string;
  name: string;
}

/**
 * 客户端直传文件到阿里云 OSS
 * 依据: 阿里云 OSS Browser.js SDK 官方文档
 * 
 * @param file 音频或视频文件
 * @returns OSS URL
 * 
 * 流程:
 * 1. 使用 ali-oss Browser.js SDK 的 put() 方法
 * 2. 获得 OSS URL (格式: https://creatabuk.oss-cn-hongkong.aliyuncs.com/...)
 * 3. 前端显式调用 POST /api/transcribe-submit，传递 file_url
 * 
 * 注意:
 * - 生产环境建议使用 STS 临时凭证，避免长期 AccessKey 暴露
 * - 开发环境可以使用 AccessKey（但不要提交到 Git）
 */
export const uploadFileToOSS = async (file: File): Promise<UploadResult> => {
  try {
    // 文件大小检查：DashScope 支持最大 2GB，时长 12 小时以内
    const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024; // 2GB
    if (file.size > MAX_FILE_SIZE) {
      throw new Error(`文件过大，最大支持 ${MAX_FILE_SIZE / 1024 / 1024 / 1024}GB`);
    }

    // 从环境变量获取 OSS 配置
    const accessKeyId = import.meta.env.VITE_OSS_ACCESS_KEY_ID;
    const accessKeySecret = import.meta.env.VITE_OSS_ACCESS_KEY_SECRET;
    const bucket = import.meta.env.VITE_OSS_BUCKET_NAME || 'creatabuk';
    const region = import.meta.env.VITE_OSS_REGION || 'oss-cn-hongkong';

    if (!accessKeyId || !accessKeySecret) {
      throw new Error('OSS 配置缺失：请设置 VITE_OSS_ACCESS_KEY_ID 和 VITE_OSS_ACCESS_KEY_SECRET');
    }

    // 创建 OSS 客户端
    const client = new OSS({
      region,
      authorizationV4: true,
      accessKeyId,
      accessKeySecret,
      bucket,
      timeout: 600000, // 10 分钟超时
    });

    // 生成唯一的文件路径
    const timestamp = Date.now();
    const randomStr = Math.random().toString(36).substring(2, 8);
    const ext = file.name.split('.').pop() || 'mp3';
    const isVideo = file.type.startsWith('video/');
    const prefix = isVideo ? 'uploads/video/' : 'uploads/audio/';
    const objectName = `${prefix}${timestamp}-${randomStr}.${ext}`;

    // 上传文件到 OSS
    const result = await client.put(objectName, file, {
      mime: file.type,
      // 如果需要设置元数据
      // meta: { originalName: file.name },
    });

    return {
      url: result.url,
      name: objectName,
    };
  } catch (error: any) {
    console.error('OSS 上传错误:', error);
    throw new Error(`文件上传失败: ${error.message || '未知错误'}`);
  }
};
