import type { VercelRequest, VercelResponse } from '@vercel/node';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createOSSClient, extractObjectNameFromUrl, generateUniqueObjectName } from './utils/ossClient.js';

/**
 * 从视频中提取音频 API
 * 依据: FFmpeg on Vercel 官方示例 + 阿里云 OSS
 * 
 * 职责: 从视频文件中提取音频轨道，上传到 OSS，返回音频 URL
 * 
 * 请求: POST /api/extract-audio
 * Body: { video_url: string }
 * 
 * 响应: { audio_url: string, message: string }
 * 
 * 限制:
 * - 视频文件大小：建议 <100MB（受 Vercel Function 执行时间限制）
 * - 执行时间：Hobby 10秒，Pro 60秒
 * - 临时存储：/tmp 最多 500MB
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let videoPath: string | null = null;
  let audioPath: string | null = null;

  try {
    // 设置 FFmpeg 路径
    if (!ffmpegStatic) {
      throw new Error('FFmpeg 二进制文件未找到');
    }
    ffmpeg.setFfmpegPath(ffmpegStatic);

    const { video_url } = req.body;

    if (!video_url) {
      return res.status(400).json({ error: '缺少 video_url 参数' });
    }

    // 生成临时文件路径
    const timestamp = Date.now();
    const tmpDir = os.tmpdir();
    videoPath = path.join(tmpDir, `video-${timestamp}.mp4`);
    audioPath = path.join(tmpDir, `audio-${timestamp}.mp3`);

    // 步骤 1: 从 OSS 下载视频文件
    const ossClient = createOSSClient();
    const objectName = extractObjectNameFromUrl(video_url);
    
    // 使用 OSS SDK 下载文件
    const result = await ossClient.get(objectName);
    if (!result.content) {
      throw new Error('从 OSS 下载视频失败：文件内容为空');
    }
    
    // 将 Buffer 写入临时文件
    fs.writeFileSync(videoPath, result.content);

    // 步骤 2: 使用 FFmpeg 提取音频
    // 重要：说话人分离功能仅支持单声道音频，因此需要转换为单声道
    await new Promise<void>((resolve, reject) => {
      ffmpeg(videoPath)
        .noVideo() // 移除视频轨道
        .audioCodec('libmp3lame') // 使用 MP3 编码
        .audioBitrate(128) // 设置比特率
        .audioChannels(1) // 转换为单声道（说话人分离功能要求）
        .on('end', () => {
          resolve();
        })
        .on('error', (err) => {
          console.error('FFmpeg 错误:', err);
          reject(new Error(`音频提取失败: ${err.message}`));
        })
        .save(audioPath);
    });

    // 步骤 3: 读取提取的音频文件
    const audioBuffer = fs.readFileSync(audioPath);

    // 步骤 4: 上传音频到 OSS
    const audioObjectName = generateUniqueObjectName('uploads/audio/', 'audio.mp3');
    const uploadResult = await ossClient.put(audioObjectName, audioBuffer, {
      mime: 'audio/mpeg',
      // 如果需要设置元数据
      // meta: { extractedFrom: objectName },
    });

    // 步骤 5: 清理临时文件
    try {
      if (videoPath && fs.existsSync(videoPath)) {
        fs.unlinkSync(videoPath);
      }
      if (audioPath && fs.existsSync(audioPath)) {
        fs.unlinkSync(audioPath);
      }
    } catch (cleanupError) {
      console.warn('清理临时文件失败:', cleanupError);
    }

    return res.status(200).json({
      audio_url: uploadResult.url,
      message: '音频提取成功'
    });

  } catch (error: any) {
    console.error('提取音频错误:', error);

    // 清理临时文件
    try {
      if (videoPath && fs.existsSync(videoPath)) {
        fs.unlinkSync(videoPath);
      }
      if (audioPath && fs.existsSync(audioPath)) {
        fs.unlinkSync(audioPath);
      }
    } catch (cleanupError) {
      console.warn('清理临时文件失败:', cleanupError);
    }

    return res.status(500).json({
      error: '提取音频失败',
      message: error.message || '未知错误'
    });
  }
}
