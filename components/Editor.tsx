import React, { useRef, useEffect } from 'react';
import { Loader2, ArrowRight, FileText, CheckCircle, ArrowLeft } from 'lucide-react';
import { EditorProps } from '../types';
import ExportButtons from './ExportButtons';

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
        // 解码 HTML 实体：如果 LLM 返回的是转义的 HTML（如 &lt;p&gt;），需要先解码
        // 根据 OpenAI 官方文档，API 返回的内容不会被转义，但 LLM 模型本身可能会输出转义的 HTML
        let finalValue = value;
        
        // 检查是否包含转义的 HTML 标签（如 &lt;p&gt; 而不是 <p>）
        // 如果包含转义字符，且转义标签的数量明显多于实际 HTML 标签，说明主要是转义的 HTML
        const escapedTagCount = (value.match(/&lt;[^&]*&gt;/g) || []).length;
        const actualTagCount = (value.match(/<[^>]*>/g) || []).length;
        const hasEscapedTags = escapedTagCount > 0 && escapedTagCount > actualTagCount;
        
        if (hasEscapedTags) {
          // 使用浏览器内置的 HTML 实体解码方法（最可靠）
          // 创建一个临时的 div 元素，将转义的 HTML 作为文本内容设置，然后读取其 innerHTML
          const tempDiv = document.createElement('div');
          tempDiv.textContent = value; // 将转义的 HTML 作为文本，浏览器会自动解码实体
          // 但这样会丢失 HTML 结构，所以我们需要另一种方法
          // 直接使用正则表达式替换（更直接可靠）
          finalValue = value
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/&#x27;/g, "'") // 十六进制格式的单引号
            .replace(/&amp;/g, '&'); // &amp; 必须在最后，避免重复替换
          
          console.log('检测到转义的 HTML，已解码', {
            原始长度: value.length,
            解码后长度: finalValue.length,
            转义标签数: escapedTagCount,
            实际标签数: actualTagCount
          });
        }
        
        // Use a simple check to avoid unnecessary re-renders if content is same
        if (contentEditableRef.current.innerHTML !== finalValue) {
          contentEditableRef.current.innerHTML = finalValue;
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
          {/* 如果是会议纪要模式（isMarkdown=true），显示导出按钮组 */}
          {isMarkdown ? (
            <ExportButtons
              targetRef={contentEditableRef}
              translations={{
                exportWord: translations.exportWord,
                exportPdf: translations.exportPdf,
                exportGenerating: translations.exportGenerating,
              }}
            />
          ) : (
            <button
              onClick={onConfirm}
              disabled={isLoading || !value.trim()}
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
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          )}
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
              // 使用 Tailwind Typography 插件美化样式，保持可编辑功能
              <div 
                ref={contentEditableRef}
                contentEditable
                onInput={handleContentChange}
                className="w-full h-full p-8 outline-none prose prose-slate prose-lg max-w-none 
                  prose-headings:font-bold prose-headings:text-slate-900
                  prose-h1:text-3xl prose-h1:mt-8 prose-h1:mb-4 prose-h1:border-b prose-h1:border-slate-200 prose-h1:pb-2
                  prose-h2:text-2xl prose-h2:mt-6 prose-h2:mb-3 prose-h2:text-slate-800
                  prose-h3:text-xl prose-h3:mt-4 prose-h3:mb-2 prose-h3:text-slate-800
                  prose-p:text-slate-700 prose-p:leading-7 prose-p:my-4
                  prose-ul:my-4 prose-ol:my-4
                  prose-li:my-2 prose-li:text-slate-700
                  prose-strong:text-slate-900 prose-strong:font-semibold
                  prose-table:w-full prose-table:border-collapse prose-table:my-4
                  prose-th:bg-slate-100 prose-th:font-semibold prose-th:border prose-th:border-slate-300 prose-th:px-4 prose-th:py-2
                  prose-td:border prose-td:border-slate-300 prose-td:px-4 prose-td:py-2
                  prose-a:text-indigo-600 prose-a:no-underline hover:prose-a:underline
                  cursor-text focus:outline-none"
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