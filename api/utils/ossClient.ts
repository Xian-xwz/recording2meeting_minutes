import OSS from 'ali-oss';

/**
 * 创建阿里云 OSS 客户端（服务端使用）
 * 用于后端 API 进行文件下载和上传操作
 * 
 * 配置来源：环境变量
 * - OSS_ACCESS_KEY_ID
 * - OSS_ACCESS_KEY_SECRET
 * - OSS_BUCKET_NAME
 * - OSS_REGION
 */
export const createOSSClient = (): OSS => {
  const accessKeyId = process.env.OSS_ACCESS_KEY_ID;
  const accessKeySecret = process.env.OSS_ACCESS_KEY_SECRET;
  const bucket = process.env.OSS_BUCKET_NAME || 'creatabuk';
  const region = process.env.OSS_REGION || 'oss-cn-hongkong';

  if (!accessKeyId || !accessKeySecret) {
    throw new Error('OSS 配置缺失：请设置 OSS_ACCESS_KEY_ID 和 OSS_ACCESS_KEY_SECRET');
  }

  return new OSS({
    region,
    authorizationV4: true,
    accessKeyId,
    accessKeySecret,
    bucket,
    timeout: 600000, // 10 分钟超时，适用于大文件
  });
};

/**
 * 从 OSS URL 中提取 Object 名称
 * 例如: https://creatabuk.oss-cn-hongkong.aliyuncs.com/path/to/file.mp3
 * 返回: path/to/file.mp3
 */
export const extractObjectNameFromUrl = (url: string): string => {
  try {
    const urlObj = new URL(url);
    // 移除开头的斜杠
    return urlObj.pathname.substring(1);
  } catch (error) {
    throw new Error(`无效的 OSS URL: ${url}`);
  }
};

/**
 * 生成唯一的文件路径
 * @param prefix 路径前缀，例如 'uploads/audio/'
 * @param originalName 原始文件名
 * @returns 完整的 OSS Object 名称
 */
export const generateUniqueObjectName = (prefix: string, originalName: string): string => {
  const timestamp = Date.now();
  const randomStr = Math.random().toString(36).substring(2, 8);
  const ext = originalName.split('.').pop() || 'mp3';
  const fileName = `${timestamp}-${randomStr}.${ext}`;
  return `${prefix}${fileName}`;
};
