import React, { useCallback, useState } from 'react';
import { Upload, FileAudio, AlertCircle } from 'lucide-react';
import { AudioUploadProps } from '../types';

const FileUpload: React.FC<AudioUploadProps> = ({ onFileSelect, translations }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const validateAndUpload = useCallback((file: File) => {
    setError(null);
    if (!file.type.startsWith('audio/')) {
      setError(translations.invalidFile);
      return;
    }
    // 文件大小限制：500MB（长音频使用异步任务）
    if (file.size > 500 * 1024 * 1024) {
      setError(translations.fileTooLarge);
      return;
    }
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
          accept="audio/*" 
          className="hidden" 
          onChange={handleInputChange}
        />
      </label>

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
