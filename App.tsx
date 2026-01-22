import React, { useState, useCallback } from 'react';
import FileUpload from './components/FileUpload';
import Editor from './components/Editor';
import { AppStep, ProcessingState, Language } from './types';
import { transcribeAudio, generateMeetingMinutes } from './services/dashScopeService';
import { Loader2, Globe } from 'lucide-react';
import { LANGUAGES, UI_TRANSLATIONS } from './constants';

const App: React.FC = () => {
  const [state, setState] = useState<ProcessingState>({
    step: AppStep.UPLOAD,
    audioFile: null,
    transcript: '',
    minutes: '',
    error: null,
    language: 'zh-CN', // Default to Simplified Chinese
  });

  const t = UI_TRANSLATIONS[state.language];

  // Handle Language Change
  const handleLanguageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setState(prev => ({ ...prev, language: e.target.value as Language }));
  };

  // Handle File Selection
  const handleFileSelect = useCallback(async (file: File) => {
    setState(prev => ({ 
      ...prev, 
      audioFile: file, 
      step: AppStep.TRANSCRIBING,
      error: null 
    }));

    try {
      // transcribeAudio 会根据文件大小自动选择路径:
      // ≤7MB: 使用短音频 API（同步）
      // >7MB: 使用 Client Upload + 异步轮询
      const transcript = await transcribeAudio(file, state.language);
      setState(prev => ({
        ...prev,
        transcript,
        step: AppStep.EDIT_TRANSCRIPT
      }));
    } catch (err: any) {
      setState(prev => ({
        ...prev,
        step: AppStep.UPLOAD,
        error: err.message || t.errorTranscribe
      }));
      console.error(err);
    }
  }, [state.language, t]);

  // Handle Transcript Confirmation -> Generate Minutes
  const handleConfirmTranscript = useCallback(async () => {
    setState(prev => ({ ...prev, step: AppStep.GENERATING_MINUTES, error: null }));

    try {
      const minutes = await generateMeetingMinutes(state.transcript, state.language);
      setState(prev => ({
        ...prev,
        minutes,
        step: AppStep.EDIT_MINUTES
      }));
    } catch (err: any) {
      setState(prev => ({
        ...prev,
        step: AppStep.EDIT_TRANSCRIPT,
        error: t.errorMinutes
      }));
      console.error(err);
    }
  }, [state.transcript, state.language, t]);

  // Handle Minutes Confirmation -> PDF
  const handleExportPDF = useCallback(() => {
    window.print();
  }, []);

  // Handle Back Navigation
  const handleBack = useCallback(() => {
    if (state.step === AppStep.EDIT_MINUTES) {
      setState(prev => ({ ...prev, step: AppStep.EDIT_TRANSCRIPT }));
    } else if (state.step === AppStep.EDIT_TRANSCRIPT) {
      setState(prev => ({ ...prev, step: AppStep.UPLOAD, transcript: '', audioFile: null }));
    }
  }, [state.step]);

  // Render content based on current step
  const renderContent = () => {
    switch (state.step) {
      case AppStep.UPLOAD:
        return (
          <div className="flex flex-col items-center justify-center flex-1 bg-gradient-to-br from-slate-50 to-indigo-50/30">
             <FileUpload onFileSelect={handleFileSelect} translations={t} />
             {state.error && (
                <div className="max-w-md mx-auto text-center text-red-600 bg-red-50 p-4 rounded-lg mt-4 border border-red-200">
                  {state.error}
                </div>
             )}
          </div>
        );

      case AppStep.TRANSCRIBING:
        return (
          <div className="flex flex-col items-center justify-center flex-1 bg-white">
            <Loader2 className="w-12 h-12 text-indigo-600 animate-spin mb-4" />
            <h3 className="text-xl font-semibold text-slate-800">{t.transcribing}</h3>
            <p className="text-slate-500 mt-2">{t.transcribingDesc}</p>
          </div>
        );

      case AppStep.EDIT_TRANSCRIPT:
        return (
          <Editor
            title={t.editTranscript}
            subtitle={t.editTranscriptDesc}
            value={state.transcript}
            onChange={(val) => setState(prev => ({ ...prev, transcript: val }))}
            onConfirm={handleConfirmTranscript}
            onBack={handleBack}
            confirmLabel={t.generateMinutes}
            translations={t}
            loadingText={t.generating}
          />
        );

      case AppStep.GENERATING_MINUTES:
        return (
          <div className="flex flex-col items-center justify-center flex-1 bg-white">
            <Loader2 className="w-12 h-12 text-indigo-600 animate-spin mb-4" />
            <h3 className="text-xl font-semibold text-slate-800">{t.generating}</h3>
            <p className="text-slate-500 mt-2">{t.generatingDesc}</p>
          </div>
        );

      case AppStep.EDIT_MINUTES:
        return (
          <Editor
            title={t.meetingMinutes}
            subtitle={t.meetingMinutesDesc}
            value={state.minutes}
            onChange={(val) => setState(prev => ({ ...prev, minutes: val }))}
            onConfirm={handleExportPDF}
            onBack={handleBack}
            isMarkdown={true}
            confirmLabel={t.downloadPdf}
            translations={t}
          />
        );

      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-50">
        {/* Navbar */}
        <div className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between no-print">
            <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold">M</div>
                <span className="font-bold text-slate-800 text-lg">{t.appTitle}</span>
            </div>
            
            <div className="flex items-center gap-4">
              {state.audioFile && (
                  <div className="hidden md:block text-sm text-slate-500 bg-slate-100 px-3 py-1 rounded-full truncate max-w-[200px]">
                      {state.audioFile.name}
                  </div>
              )}
              
              <div className="relative flex items-center">
                <Globe className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                <select 
                  value={state.language}
                  onChange={handleLanguageChange}
                  className="pl-9 pr-8 py-1.5 text-sm bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent appearance-none cursor-pointer hover:bg-slate-50"
                >
                  {LANGUAGES.map(lang => (
                    <option key={lang.code} value={lang.code}>{lang.label}</option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-500">
                  <svg className="h-4 w-4 fill-current" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
                </div>
              </div>
            </div>
        </div>

        {/* Main Area */}
        {renderContent()}
    </div>
  );
};

export default App;
