import React, { useCallback, useState } from 'react';
import { Upload, FileAudio, AlertCircle, Clock } from 'lucide-react';
import { AudioUploadProps } from '../types';

const FileUpload: React.FC<AudioUploadProps> = ({ onFileSelect, translations }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  /**
   * 估算处理时间（分钟）
   * 音频：1分钟音频约需1-2分钟处理
   * 视频：1分钟视频约需2-3分钟处理（包含音频提取）
   */
  const estimateProcessingTime = (file: File): string => {
    const isVideo = file.type.startsWith('video/');
    
    // 粗略估算：假设平均比特率
    // 音频：约 1MB/分钟（128kbps MP3）
    // 视频：约 10-20MB/分钟（取决于分辨率）
    const estimatedDurationMinutes = isVideo 
      ? Math.max(1, Math.round(file.size / (15 * 1024 * 1024))) // 假设 15MB/分钟
      : Math.max(1, Math.round(file.size / (1024 * 1024))); // 假设 1MB/分钟
    
    const processingTimeMinutes = isVideo
      ? estimatedDurationMinutes * 2.5 // 视频：2-3倍
      : estimatedDurationMinutes * 1.5; // 音频：1-2倍
    
    if (processingTimeMinutes < 1) {
      return '约 30 秒';
    } else if (processingTimeMinutes < 60) {
      return `约 ${Math.ceil(processingTimeMinutes)} 分钟`;
    } else {
      const hours = Math.floor(processingTimeMinutes / 60);
      const minutes = Math.ceil(processingTimeMinutes % 60);
      return `约 ${hours} 小时 ${minutes > 0 ? minutes + ' 分钟' : ''}`;
    }
  };

  const validateAndUpload = useCallback((file: File) => {
    setError(null);
    
    // 检查文件类型：支持音频和视频
    const isAudio = file.type.startsWith('audio/');
    const isVideo = file.type.startsWith('video/');
    
    if (!isAudio && !isVideo) {
      setError(translations.invalidFile);
      return;
    }
    
    // 文件大小限制：
    // - 音频：最大 2GB（与 DashScope 限制对齐）
    // - 视频：建议 <100MB（避免 Function 超时）
    const maxAudioSize = 2 * 1024 * 1024 * 1024; // 2GB
    const maxVideoSize = 100 * 1024 * 1024; // 100MB
    
    if (isAudio && file.size > maxAudioSize) {
      setError(translations.fileTooLarge);
      return;
    }
    
    if (isVideo && file.size > maxVideoSize) {
      setError(translations.fileTooLarge);
      return;
    }
    
    // 设置选中的文件（用于显示提示）
    setSelectedFile(file);
    
    // 立即上传，提示会在上传过程中显示
    onFileSelect(file);
  }, [onFileSelect, translations]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndUpload(e.dataTransfer.files[0]);
    }
  }, [validateAndUpload]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      validateAndUpload(e.target.files[0]);
    }
  }, [validateAndUpload]);

  return (
    <div className="flex flex-col items-center justify-center w-full max-w-2xl mx-auto h-96 p-6">
      <div className="text-center mb-8">
        <h1 className="text-4xl font-bold text-slate-800 mb-2">{translations.appTitle}</h1>
        <p className="text-slate-500">{translations.appDesc}</p>
      </div>

      <label
        htmlFor="audio-upload"
        className={`relative flex flex-col items-center justify-center w-full h-64 border-2 border-dashed rounded-2xl cursor-pointer transition-all duration-300 ease-in-out
          ${isDragging 
            ? 'border-indigo-500 bg-indigo-50 scale-[1.02]' 
            : 'border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400'
          }
        `}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="flex flex-col items-center justify-center pt-5 pb-6 text-center">
          <div className={`p-4 rounded-full mb-4 ${isDragging ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-500'}`}>
            {isDragging ? <Upload className="w-8 h-8" /> : <FileAudio className="w-8 h-8" />}
          </div>
          <p className="mb-2 text-lg text-slate-700 font-medium">
            <span className="font-semibold text-indigo-600">{translations.clickUpload}</span> {translations.dragDrop}
          </p>
          <p className="text-sm text-slate-400">{translations.fileTypeHint}</p>
        </div>
        <input 
          id="audio-upload" 
          type="file" 
          accept="audio/*,video/*" 
          className="hidden" 
          onChange={handleInputChange}
        />
      </label>

      {/* 处理时间估算提示 */}
      {selectedFile && !error && (
        <div className={`mt-4 flex items-start gap-2 p-3 text-sm rounded-lg border animate-fade-in ${
          selectedFile.type.startsWith('video/')
            ? 'bg-amber-50 border-amber-200 text-amber-800'
            : 'bg-blue-50 border-blue-200 text-blue-800'
        }`}>
          <Clock className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div className="flex-1">
            <p className="font-medium">
              {selectedFile.type.startsWith('video/') 
                ? translations.videoProcessingHint 
                : translations.audioProcessingHint}
            </p>
            <p className="mt-1 text-xs opacity-80">
              预计处理时间：{estimateProcessingTime(selectedFile)}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center p-3 text-sm text-red-600 bg-red-50 rounded-lg border border-red-100 animate-fade-in">
          <AlertCircle className="w-4 h-4 mr-2" />
          {error}
        </div>
      )}
    </div>
  );
};

export default FileUpload;
