import React from 'react';
import { FileDown, FileText, Loader2 } from 'lucide-react';
import { useExport } from '../hooks/useExport';

export interface ExportButtonsProps {
  /** 指向包含会议纪要内容的 DOM 元素引用 */
  targetRef: React.RefObject<HTMLElement>;
  /** 翻译文本 */
  translations?: {
    exportWord?: string;
    exportPdf?: string;
    exportGenerating?: string;
  };
}

/**
 * 导出按钮组件
 * 提供 PDF 和 Word 导出功能
 */
const ExportButtons: React.FC<ExportButtonsProps> = ({
  targetRef,
  translations = {},
}) => {
  const { exportToPDF, exportToWord, isExporting } = useExport();

  const handleExportPDF = async () => {
    await exportToPDF(targetRef);
  };

  const handleExportWord = async () => {
    await exportToWord(targetRef);
  };

  const defaultTranslations = {
    exportWord: '导出 Word',
    exportPdf: '导出 PDF',
    exportGenerating: '生成中...',
  };

  const t = { ...defaultTranslations, ...translations };

  return (
    <div className="flex gap-2">
      {/* 导出 Word 按钮 */}
      <button
        onClick={handleExportWord}
        disabled={isExporting}
        className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm hover:shadow flex items-center gap-2 font-medium"
        title={t.exportWord}
      >
        {isExporting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            {t.exportGenerating}
          </>
        ) : (
          <>
            <FileText className="w-4 h-4" />
            {t.exportWord}
          </>
        )}
      </button>

      {/* 导出 PDF 按钮 */}
      <button
        onClick={handleExportPDF}
        disabled={isExporting}
        className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm hover:shadow flex items-center gap-2 font-medium"
        title={t.exportPdf}
      >
        {isExporting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            {t.exportGenerating}
          </>
        ) : (
          <>
            <FileDown className="w-4 h-4" />
            {t.exportPdf}
          </>
        )}
      </button>
    </div>
  );
};

export default ExportButtons;
