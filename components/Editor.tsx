import React, { useRef, useEffect } from 'react';
import { Loader2, ArrowRight, FileText, CheckCircle, ArrowLeft } from 'lucide-react';
import { EditorProps } from '../types';

const Editor: React.FC<EditorProps> = ({
  title,
  subtitle,
  value,
  onChange,
  onConfirm,
  onBack,
  isMarkdown = false, // In this context, isMarkdown=true means "Meeting Minutes Mode" (HTML/Rich Text)
  isLoading = false,
  loadingText,
  confirmLabel,
  translations
}) => {
  const displayLoadingText = loadingText || translations.loading;
  
  // Ref for the contentEditable element
  const contentEditableRef = useRef<HTMLDivElement>(null);

  // Sync value to contentEditable when it changes externally (and not focused)
  useEffect(() => {
    if (isMarkdown && contentEditableRef.current) {
      // Only update if the element is not focused to prevent cursor jumping
      if (document.activeElement !== contentEditableRef.current) {
        // Use a simple check to avoid unnecessary re-renders if content is same
        if (contentEditableRef.current.innerHTML !== value) {
          contentEditableRef.current.innerHTML = value;
        }
      }
    }
  }, [value, isMarkdown]);

  const handleContentChange = (e: React.FormEvent<HTMLDivElement>) => {
    onChange(e.currentTarget.innerHTML);
  };

  return (
    <div className="flex flex-col h-full w-full max-w-6xl mx-auto px-4 py-6 md:py-8">
      {/* Header */}
      <div className="flex justify-between items-end mb-6 no-print">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <FileText className="w-6 h-6 text-indigo-600" />
            {title}
          </h2>
          {subtitle && <p className="text-slate-500 mt-1 text-sm">{subtitle}</p>}
        </div>
        
        <div className="flex gap-3">
          {onBack && !isLoading && (
             <button
             onClick={onBack}
             className="px-4 py-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-2 font-medium shadow-sm"
           >
             <ArrowLeft className="w-4 h-4" />
             {translations.back}
           </button>
          )}
          <button
            onClick={onConfirm}
            disabled={isLoading || (!value.trim() && !isMarkdown)} // value might be empty string in contentEditable init
            className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm hover:shadow flex items-center gap-2 font-medium min-w-[140px] justify-center"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {displayLoadingText}
              </>
            ) : (
              <>
                {confirmLabel}
                {isMarkdown ? <CheckCircle className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden flex flex-col min-h-0">
         {/* Toolbar / Label */}
         <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-700 uppercase tracking-wider flex justify-between items-center no-print">
            <span>{translations.editor}</span>
            {isMarkdown && <span className="text-[10px] bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded">{translations.markdownSupported}</span>}
         </div>

         {/* Editor Area */}
         <div className="flex-1 overflow-y-auto">
            {isMarkdown ? (
              // WYSIWYG Editor (ContentEditable) for Minutes
              <div 
                ref={contentEditableRef}
                contentEditable
                onInput={handleContentChange}
                className="w-full h-full p-8 outline-none prose prose-slate prose-lg max-w-none text-gray-900 prose-headings:text-black prose-p:text-gray-900 prose-li:text-gray-900 prose-strong:text-black cursor-text"
                style={{ minHeight: '100%' }}
              />
            ) : (
              // Textarea for Transcript
              <textarea
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="w-full h-full p-6 resize-none focus:outline-none focus:ring-0 text-gray-900 bg-white text-base leading-relaxed font-sans"
                placeholder={translations.placeholder}
                spellCheck={false}
              />
            )}
         </div>
      </div>
    </div>
  );
};

export default Editor;