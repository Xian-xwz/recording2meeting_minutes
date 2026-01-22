import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDashScopeApiKey } from './utils.js';

const DASHSCOPE_TASK_API_URL = "https://dashscope.aliyuncs.com/api/v1/tasks";

/**
 * 查询转录任务状态 API
 * 依据: DashScope ASR REST API 文档
 * 
 * 职责: 查询任务状态，如果成功则下载并解析 transcription_url JSON
 * 
 * 请求: GET /api/transcribe-status?task_id=xxx
 * 注意: 虽然前端使用 GET，但后端调用 DashScope API 时使用 POST
 * 
 * 响应:
 * - 处理中: { status: 'PENDING' | 'RUNNING', message: string }
 * - 成功: { status: 'SUCCEEDED', transcript: string }
 * - 失败: { status: 'FAILED', message: string }
 * 
 * 关键: transcription_url 的下载和解析在后端完成，避免前端 CORS 问题
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  // 允许 GET 请求（前端调用）
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const apiKey = getDashScopeApiKey();

    // 支持两种参数名: task_id 或 taskId（向后兼容）
    const taskId = (req.query.task_id || req.query.taskId) as string;
    if (!taskId) {
      return res.status(400).json({ error: '缺少 task_id 参数' });
    }

    // 查询任务状态 - 注意: 根据官方文档，查询接口使用 POST 方法
    // 参考: https://help.aliyun.com/zh/model-studio/paraformer-recorded-speech-recognition-restful-api
    // 官方 Python 示例中，查询接口也需要 X-DashScope-Async header
    const response = await fetch(`${DASHSCOPE_TASK_API_URL}/${taskId}`, {
      method: 'POST', // 官方文档明确说明查询接口使用 POST
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-DashScope-Async': 'enable', // 官方 Python 示例中包含此 header
      },
    });

    if (!response.ok) {
      return res.status(response.status).json({ 
        error: '查询任务状态失败',
        message: `HTTP ${response.status}`
      });
    }

    const data = await response.json();
    const output = data.output;
    const taskStatus = output?.task_status;

    // 如果任务完成，下载并解析 transcription_url JSON
    if (taskStatus === 'SUCCEEDED') {
      // 根据官方文档，Paraformer 返回格式为: output.results[].transcription_url
      // qwen3-asr-flash-filetrans 返回格式为: output.result.transcription_url
      const transcriptionUrl = output.results?.[0]?.transcription_url || output.result?.transcription_url;
      
      if (!transcriptionUrl) {
        return res.status(500).json({ 
          status: 'SUCCEEDED',
          error: '未找到 transcription_url',
          message: '任务完成但未找到转录结果 URL',
          rawOutput: output
        });
      }

      try {
        // 后端 fetch 下载 JSON 文件
        const jsonResponse = await fetch(transcriptionUrl);
        
        if (!jsonResponse.ok) {
          throw new Error(`下载转录结果失败: ${jsonResponse.status}`);
        }

        const transcriptionData = await jsonResponse.json();
        
        // 调试：打印实际返回的数据结构（用于排查说话人分离问题）
        console.log('转录结果数据结构:', {
          hasTranscripts: !!transcriptionData.transcripts,
          transcriptsLength: transcriptionData.transcripts?.length || 0,
          firstTranscript: transcriptionData.transcripts?.[0] ? {
            hasSentences: !!transcriptionData.transcripts[0].sentences,
            sentencesLength: transcriptionData.transcripts[0].sentences?.length || 0,
            firstSentence: transcriptionData.transcripts[0].sentences?.[0] ? {
              hasSpeakerId: 'speaker_id' in transcriptionData.transcripts[0].sentences[0],
              speakerId: transcriptionData.transcripts[0].sentences[0].speaker_id,
              text: transcriptionData.transcripts[0].sentences[0].text?.substring(0, 30),
              allKeys: Object.keys(transcriptionData.transcripts[0].sentences[0])
            } : null
          } : null
        });
        
        // 根据官方文档，paraformer-v2 返回格式为:
        // {
        //   "file_url": "...",
        //   "properties": {...},
        //   "transcripts": [
        //     {
        //       "channel_id": 0,
        //       "text": "完整文本",
        //       "sentences": [
        //         {
        //           "begin_time": 100,
        //           "end_time": 3820,
        //           "text": "句子文本",
        //           "sentence_id": 1,
        //           "speaker_id": 0 // 说话人ID（启用说话人分离时显示，从0开始）
        //         }
        //       ]
        //     }
        //   ]
        // }
        let transcript = '';
        let hasSpeakerInfo = false;
        
        if (transcriptionData.transcripts && Array.isArray(transcriptionData.transcripts)) {
          // 检查是否有说话人信息（speaker_id 字段）
          const firstTranscript = transcriptionData.transcripts[0];
          if (firstTranscript?.sentences && Array.isArray(firstTranscript.sentences)) {
            hasSpeakerInfo = firstTranscript.sentences.some((s: any) => 
              s.speaker_id !== undefined && s.speaker_id !== null
            );
          }
          
          if (hasSpeakerInfo) {
            // 如果有说话人信息，按时间顺序和说话人分组显示
            // 先收集所有句子，按时间排序
            const allSentences: Array<{speakerId: number, text: string, beginTime: number}> = [];
            transcriptionData.transcripts.forEach((t: any) => {
              if (t.sentences && Array.isArray(t.sentences)) {
                t.sentences.forEach((s: any) => {
                  // Paraformer 返回的 speaker_id 是数字（0, 1, 2...）
                  const speakerId = s.speaker_id !== undefined && s.speaker_id !== null ? s.speaker_id : -1;
                  const text = s.text || '';
                  if (text) {
                    allSentences.push({
                      speakerId: speakerId,
                      text: text,
                      beginTime: s.begin_time || 0
                    });
                  }
                });
              }
            });
            
            // 按时间排序
            allSentences.sort((a, b) => a.beginTime - b.beginTime);
            
            // 按说话人分组，保持时间顺序（同一说话人的连续句子合并）
            const speakerGroups: Array<{speakerId: number, texts: string[]}> = [];
            let currentSpeaker: number | null = null;
            let currentGroup: string[] = [];
            
            allSentences.forEach((s) => {
              if (s.speakerId !== currentSpeaker) {
                // 切换说话人，保存上一组
                if (currentGroup.length > 0 && currentSpeaker !== null && currentSpeaker >= 0) {
                  speakerGroups.push({
                    speakerId: currentSpeaker,
                    texts: currentGroup
                  });
                }
                // 开始新的一组
                currentSpeaker = s.speakerId;
                currentGroup = [s.text];
              } else {
                // 同一说话人，追加文本
                currentGroup.push(s.text);
              }
            });
            
            // 保存最后一组
            if (currentGroup.length > 0 && currentSpeaker !== null && currentSpeaker >= 0) {
              speakerGroups.push({
                speakerId: currentSpeaker,
                texts: currentGroup
              });
            }
            
            // 格式化输出
            const speakerTexts: string[] = [];
            speakerGroups.forEach((group) => {
              const speakerLabel = `说话人${group.speakerId + 1}`;
              speakerTexts.push(`【${speakerLabel}】\n${group.texts.join(' ')}`);
            });
            
            transcript = speakerTexts.join('\n\n');
            
            // 调试：打印说话人分组结果
            console.log('说话人分离成功:', {
              speakerCount: speakerGroups.length,
              totalSentences: allSentences.length,
              speakerIds: Array.from(new Set(allSentences.map(s => s.speakerId)))
            });
          } else {
            // 没有说话人信息，使用原有逻辑
            console.warn('未检测到说话人信息 - 可能原因: 1) 音频是多声道的 2) diarization_enabled 未生效 3) 音频中只有一个人说话');
            
            // 提取所有音轨的文本（通常只有一个音轨）
            transcript = transcriptionData.transcripts
              .map((t: any) => t.text || '')
              .filter(Boolean)
              .join('\n');
            
            // 如果没有 text 字段，尝试从 sentences 拼接
            if (!transcript && transcriptionData.transcripts[0]?.sentences) {
              transcript = transcriptionData.transcripts[0].sentences
                .map((s: any) => s.text || '')
                .filter(Boolean)
                .join('\n');
            }
          }
        } else if (transcriptionData.text) {
          // 兼容其他可能的格式
          transcript = transcriptionData.text;
        } else {
          // 如果格式未知，尝试提取所有文本字段
          transcript = JSON.stringify(transcriptionData);
        }

        if (!transcript || transcript.trim().length === 0) {
          return res.status(500).json({ 
            status: 'SUCCEEDED',
            error: '未生成转录文本',
            message: '转录结果为空',
            rawData: transcriptionData
          });
        }

        return res.status(200).json({ 
          status: 'SUCCEEDED',
          transcript: transcript
        });
      } catch (downloadError: any) {
        console.error('下载 transcription_url 错误:', downloadError);
        return res.status(500).json({
          status: 'SUCCEEDED',
          error: '下载转录结果失败',
          message: downloadError.message || '未知错误'
        });
      }
    } else if (taskStatus === 'FAILED') {
      return res.status(200).json({ 
        status: 'FAILED',
        message: output?.message || '任务失败'
      });
    } else if (taskStatus === 'PENDING' || taskStatus === 'RUNNING') {
      return res.status(200).json({ 
        status: taskStatus,
        message: taskStatus === 'PENDING' ? '任务等待中...' : '任务处理中...'
      });
    } else {
      return res.status(200).json({ 
        status: taskStatus || 'UNKNOWN',
        message: '未知状态'
      });
    }

  } catch (error: any) {
    console.error('查询任务状态错误:', error);
    return res.status(500).json({ 
      error: '查询失败',
      message: error.message || '未知错误'
    });
  }
}
