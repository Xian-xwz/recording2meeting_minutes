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
// 长音频：使用异步任务 API + Vercel Blob（无大小限制，但建议 ≤500MB）
const MAX_AUDIO_SIZE = 500 * 1024 * 1024; // 500MB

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
      throw new Error(`文件过大，最大支持 ${MAX_AUDIO_SIZE / 1024 / 1024}MB 的文件。`);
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
  const maxAttempts = 120; // 最多轮询 120 次（约 6 分钟，3秒间隔）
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
 * 智能选择转录方式（根据文件大小自动选择）
 * 所有音频都通过后端 API 调用，避免 CORS 问题
 */
export const transcribeAudio = async (audioFile: File, language: Language): Promise<string> => {
  // 如果文件 ≤7MB，使用短音频 API（通过后端）
  if (audioFile.size <= MAX_SHORT_AUDIO_SIZE) {
    return transcribeShortAudio(audioFile, language);
  }
  
  // 否则使用长音频 API（通过后端）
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
