import { Language } from "../types";
import { fileToBase64DataUri } from "../utils/fileHelpers";
import { PROMPTS } from "../constants";

// DashScope API 配置
const DASHSCOPE_API_URL = "https://dashscope.aliyuncs.com/api/v1/services/audio/asr/multimodal";
const DASHSCOPE_ASYNC_API_URL = "https://dashscope.aliyuncs.com/api/v1/services/audio/asr/transcription";
const DASHSCOPE_TASK_API_URL = "https://dashscope.aliyuncs.com/api/v1/tasks";
// DashScope 文本生成 API（兼容 OpenAI 格式）
const DASHSCOPE_TEXT_GENERATION_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";

// 模型配置
const ASR_MODEL_SHORT = "qwen3-asr-flash"; // 短音频模型（支持 Base64，≤30秒）
const ASR_MODEL_LONG = "paraformer-v2"; // 长音频模型（异步任务）
const TEXT_MODEL = "qwen-max"; // 文本生成模型（用于生成会议纪要）

// 文件大小限制（字节）
// 短音频：使用 MultiModalConversation API（Base64，≤10MB Base64 编码后）
const MAX_SHORT_AUDIO_SIZE = 7 * 1024 * 1024; // 7MB（Base64 编码后约 10MB）
// 长音频：使用异步任务 API + Vercel Blob（DashScope 支持最大 2GB，时长 12 小时以内）
const MAX_AUDIO_SIZE = 2 * 1024 * 1024 * 1024; // 2GB（与 DashScope 限制对齐）

// 获取 API Key（现在主要用于生成会议纪要，音频转录通过后端）
const getApiKey = (): string => {
  // 优先使用 Vite 环境变量，然后是 Node.js 环境变量
  const apiKey = import.meta.env.VITE_DASHSCOPE_API_KEY || 
                 import.meta.env.DASHSCOPE_API_KEY ||
                 (typeof process !== 'undefined' ? process.env.DASHSCOPE_API_KEY : undefined);
  
  if (!apiKey) {
    throw new Error("DASHSCOPE_API_KEY environment variable is missing. Please set VITE_DASHSCOPE_API_KEY in your .env.local file and restart the dev server.");
  }
  return apiKey;
};

// 语言代码映射
const getLanguageCode = (language: Language): string => {
  const map: Record<Language, string> = {
    'zh-CN': 'zh',
    'zh-TW': 'zh',
    'en': 'en'
  };
  return map[language] || 'zh';
};

/**
 * 短音频转录（通过后端 API 代理，使用 Base64）
 * 适用于：≤7MB 的音频文件
 */
export const transcribeShortAudio = async (audioFile: File, language: Language): Promise<string> => {
  try {
    // 检查文件大小
    if (audioFile.size > MAX_SHORT_AUDIO_SIZE) {
      throw new Error(`文件过大，短音频模式仅支持 ${MAX_SHORT_AUDIO_SIZE / 1024 / 1024}MB 以下的文件。`);
    }

    // 将文件转换为 Base64
    const audioDataUri = await fileToBase64DataUri(audioFile);
    // 提取 Base64 数据（去掉 data URI 前缀）
    const base64Data = audioDataUri.includes(',') 
      ? audioDataUri.split(',')[1] 
      : audioDataUri;

    // 通过后端 API 调用（避免 CORS 问题）
    const response = await fetch('/api/transcribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        audioData: base64Data,
        mimeType: audioFile.type,
        fileName: audioFile.name,
        language: getLanguageCode(language),
        isShort: true // 标记为短音频
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || `后端 API 请求失败: ${response.status}`);
    }

    const data = await response.json();
    
    if (!data.transcript) {
      throw new Error("未生成转录文本，请检查音频文件格式。");
    }

    return data.transcript;

  } catch (error: any) {
    console.error("DashScope 短音频转录错误:", error);
    throw error;
  }
};

/**
 * 提交转录任务（异步）
 * 适用于：>7MB 的音频文件，使用 Client Upload + 异步任务
 * 
 * @param fileUrl Blob URL
 * @param language 语言
 * @returns task_id
 */
export const submitTranscriptionTask = async (
  fileUrl: string,
  language: Language
): Promise<string> => {
  try {
    const response = await fetch('/api/transcribe-submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        file_url: fileUrl,
        language: language,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || `提交任务失败: ${response.status}`);
    }

    const data = await response.json();
    
    if (!data.task_id) {
      throw new Error('未获取到 task_id');
    }

    return data.task_id;
  } catch (error: any) {
    console.error("提交转录任务错误:", error);
    throw error;
  }
};

/**
 * 长音频转录（通过 Client Upload + 异步任务）
 * 适用于：>7MB 的音频文件（支持最大 500MB）
 * 
 * 注意: 此函数需要先调用 uploadAudioToBlob 上传文件
 * 建议使用新的工作流: uploadAudioToBlob -> submitTranscriptionTask -> pollTranscriptionTask
 */
export const transcribeLongAudio = async (audioFile: File, language: Language): Promise<string> => {
  try {
    // 检查文件大小
    if (audioFile.size > MAX_AUDIO_SIZE) {
      throw new Error(`文件过大，最大支持 ${MAX_AUDIO_SIZE / 1024 / 1024 / 1024}GB（2GB）的文件。`);
    }

    // 导入 blobUploadService（动态导入避免循环依赖）
    const { uploadAudioToBlob } = await import('./blobUploadService');
    
    // 步骤 1: 客户端直传到 Blob
    const { url } = await uploadAudioToBlob(audioFile);
    
    // 步骤 2: 提交转录任务
    const taskId = await submitTranscriptionTask(url, language);
    
    // 步骤 3: 轮询任务状态
    return await pollTranscriptionTask(taskId);

  } catch (error: any) {
    console.error("DashScope 长音频转录错误:", error);
    throw error;
  }
};

/**
 * 轮询转录任务状态
 * 
 * @param taskId 任务 ID
 * @param onProgress 进度回调（可选）
 * @returns 转录文本
 */
export const pollTranscriptionTask = async (
  taskId: string,
  onProgress?: (status: string, message: string) => void
): Promise<string> => {
  // 轮询超时设置：支持长录音（1小时+）
  // DashScope 处理速度：数百倍加速，1小时录音通常需要 5-15 分钟
  // 设置 400 次 × 3秒 = 20 分钟，足够覆盖排队 + 处理时间
  const maxAttempts = 400; // 最多轮询 400 次（约 20 分钟，3秒间隔）
  const pollInterval = 3000; // 每 3 秒轮询一次

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    // 使用 task_id 参数（新 API）
    const response = await fetch(`/api/transcribe-status?task_id=${taskId}`);
    
    if (!response.ok) {
      throw new Error(`查询任务状态失败: ${response.status}`);
    }

    const data = await response.json();
    const status = data.status;

    // 通知进度
    if (onProgress) {
      onProgress(status, data.message || '');
    }

    if (status === 'SUCCEEDED') {
      if (!data.transcript) {
        throw new Error('任务完成但未生成转录文本');
      }
      return data.transcript;
    } else if (status === 'FAILED') {
      throw new Error(data.message || '转录任务失败');
    } else if (status === 'PENDING' || status === 'RUNNING') {
      // 继续轮询
      await new Promise(resolve => setTimeout(resolve, pollInterval));
    } else {
      throw new Error(`未知的任务状态: ${status}`);
    }
  }

  throw new Error('转录任务超时，请稍后重试');
};

/**
 * 从视频中提取音频
 * 适用于：视频文件（MP4、MOV、AVI 等）
 * 
 * @param videoFile 视频文件
 * @returns 音频文件的 Blob URL
 */
export const extractAudioFromVideo = async (videoFile: File): Promise<string> => {
  try {
    // 检查文件大小
    const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100MB（避免 Function 超时）
    if (videoFile.size > MAX_VIDEO_SIZE) {
      throw new Error(`视频文件过大，建议使用 ${MAX_VIDEO_SIZE / 1024 / 1024}MB 以下的文件`);
    }

    // 导入 blobUploadService（动态导入避免循环依赖）
    const { uploadAudioToBlob } = await import('./blobUploadService');
    
    // 步骤 1: 上传视频到 Blob
    const { url: videoUrl } = await uploadAudioToBlob(videoFile);
    
    // 步骤 2: 调用后端 API 提取音频
    const response = await fetch('/api/extract-audio', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        video_url: videoUrl,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || `提取音频失败: ${response.status}`);
    }

    const data = await response.json();
    
    if (!data.audio_url) {
      throw new Error('未获取到音频 URL');
    }

    return data.audio_url;
  } catch (error: any) {
    console.error("视频音频提取错误:", error);
    throw error;
  }
};

/**
 * 处理视频文件：提取音频 → 转录
 * 适用于：视频文件（MP4、MOV、AVI 等）
 * 
 * 注意：从视频提取的音频统一使用异步任务 API，避免同步调用权限问题
 */
export const transcribeVideo = async (videoFile: File, language: Language): Promise<string> => {
  try {
    // 步骤 1: 提取音频
    const audioUrl = await extractAudioFromVideo(videoFile);
    
    // 步骤 2: 提交转录任务（使用提取的音频 URL，统一使用异步 API）
    const taskId = await submitTranscriptionTask(audioUrl, language);
    
    // 步骤 3: 轮询任务状态
    const transcript = await pollTranscriptionTask(taskId);

    return transcript;
  } catch (error: any) {
    console.error("视频转录错误:", error);
    throw error;
  }
};

/**
 * 智能选择转录方式（统一使用异步任务 API 以支持说话人分离）
 * 所有音频都通过后端 API 调用，避免 CORS 问题
 * 
 * 注意：
 * - 统一使用 paraformer-v2 异步任务 API，支持说话人分离功能
 * - 从视频提取的音频也统一使用异步任务 API
 */
export const transcribeAudio = async (audioFile: File, language: Language): Promise<string> => {
  // 统一使用异步任务 API（paraformer-v2），支持说话人分离
  // 不再根据文件大小区分，所有音频都走异步流程
  return transcribeLongAudio(audioFile, language);
};

/**
 * 生成会议纪要（使用后端 API，调用 Qwen-max）
 * 
 * 注意: 现在通过后端 API 调用，使用 openai npm 包
 */
export const generateMeetingMinutes = async (transcript: string, language: Language): Promise<string> => {
  try {
    const response = await fetch('/api/generate-minutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        transcript,
        language,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || `生成纪要失败: ${response.status}`);
    }

    const data = await response.json();
    
    if (!data.minutes) {
      throw new Error('未生成会议纪要');
    }

    return data.minutes;
  } catch (error: any) {
    console.error("生成会议纪要错误:", error);
    throw error;
  }
};
