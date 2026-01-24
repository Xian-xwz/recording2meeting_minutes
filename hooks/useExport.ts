import { useCallback, useState } from 'react';
import html2pdf from 'html2pdf.js';
import { asBlob } from 'html-docx-js-typescript';

// 缓存已转换的 blob URL，避免重复转换
const blobUrlCache = new Map<string, string>();

/**
 * 将 blob URL 转换为 Base64 data URI
 */
const blobUrlToBase64 = async (blobUrl: string): Promise<string> => {
  // 检查缓存
  if (blobUrlCache.has(blobUrl)) {
    return blobUrlCache.get(blobUrl)!;
  }

  try {
    const response = await fetch(blobUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        // 存入缓存
        blobUrlCache.set(blobUrl, base64);
        resolve(base64);
      };
      reader.onerror = () => {
        console.error('FileReader 读取失败:', blobUrl);
        reject(new Error('图片读取失败'));
      };
      reader.readAsDataURL(blob);
    });
  } catch (error: any) {
    console.error('blob URL 转换失败:', blobUrl, error);
    // 返回空字符串，后续会移除该图片
    return '';
  }
};

/**
 * 从 CSS 字符串中提取所有 blob URL
 */
const extractBlobUrlsFromCss = (cssText: string): string[] => {
  const blobUrlRegex = /blob:[^\s"'()]+/gi;
  const matches = cssText.match(blobUrlRegex);
  return matches || [];
};

/**
 * 预处理 DOM：将所有 blob URL 图片转换为 Base64
 * 扫描范围：
 * 1. <img> 标签的 src 和 data-src 属性
 * 2. 内联 style 属性中的 background-image: url(blob:...)
 * 3. <style> 标签内的 CSS 规则
 * 返回处理后的克隆 DOM
 */
const preprocessDomForExport = async (element: HTMLElement): Promise<HTMLElement> => {
  // 深度克隆 DOM
  const clone = element.cloneNode(true) as HTMLElement;
  
  // 收集所有需要转换的 blob URL
  interface BlobUrlTask {
    type: 'img-src' | 'style-background' | 'style-tag';
    element: HTMLElement;
    url: string;
    property?: string; // 用于 style 属性中的 background-image
  }
  
  const blobUrlTasks: BlobUrlTask[] = [];
  
  // 1. 扫描 <img> 标签的 src 和 data-src 属性
  const images = clone.querySelectorAll('img');
  images.forEach((img) => {
    const src = img.getAttribute('src') || img.getAttribute('data-src') || '';
    if (src.startsWith('blob:')) {
      blobUrlTasks.push({ type: 'img-src', element: img as HTMLElement, url: src });
    }
  });
  
  // 2. 扫描所有元素的内联 style 属性中的 background-image
  const allElements = clone.querySelectorAll('*');
  allElements.forEach((el) => {
    const htmlEl = el as HTMLElement;
    const inlineStyle = htmlEl.getAttribute('style');
    if (inlineStyle) {
      const blobUrls = extractBlobUrlsFromCss(inlineStyle);
      blobUrls.forEach((url) => {
        blobUrlTasks.push({
          type: 'style-background',
          element: htmlEl,
          url,
          property: 'background-image',
        });
      });
    }
  });
  
  // 3. 扫描 <style> 标签内的 CSS 规则
  const styleTags = clone.querySelectorAll('style');
  styleTags.forEach((styleTag) => {
    const cssText = styleTag.textContent || '';
    const blobUrls = extractBlobUrlsFromCss(cssText);
    blobUrls.forEach((url) => {
      blobUrlTasks.push({
        type: 'style-tag',
        element: styleTag as HTMLElement,
        url,
      });
    });
  });
  
  // 如果没有 blob URL，验证后直接返回
  if (blobUrlTasks.length === 0) {
    // 验证：检查是否还有遗漏的 blob URL
    const htmlContent = clone.innerHTML;
    const remainingBlobs = htmlContent.match(/blob:/gi);
    if (remainingBlobs) {
      console.warn(
        `⚠️ 警告：发现 ${remainingBlobs.length} 个未处理的 blob URL！`,
        '可能存在于未扫描的位置（如 data-* 属性、JavaScript 生成的动态内容等）'
      );
      console.warn('未处理的 blob URL 位置示例:', htmlContent.substring(0, 500));
    }
    return clone;
  }
  
  console.log(`发现 ${blobUrlTasks.length} 个 blob URL，开始转换...`, {
    imgSrc: blobUrlTasks.filter(t => t.type === 'img-src').length,
    styleBackground: blobUrlTasks.filter(t => t.type === 'style-background').length,
    styleTag: blobUrlTasks.filter(t => t.type === 'style-tag').length,
  });
  
  // 批量转换（限制并发数为 5，避免浏览器卡死）
  const CONCURRENT_LIMIT = 5;
  const conversionResults: Array<{ task: BlobUrlTask; base64: string }> = [];
  
  // 去重：相同的 blob URL 只转换一次
  const uniqueUrls = Array.from(new Set(blobUrlTasks.map(t => t.url)));
  const urlToBase64 = new Map<string, string>();
  
  for (let i = 0; i < uniqueUrls.length; i += CONCURRENT_LIMIT) {
    const batch = uniqueUrls.slice(i, i + CONCURRENT_LIMIT);
    const batchResults = await Promise.all(
      batch.map(async (url) => {
        const base64 = await blobUrlToBase64(url);
        return { url, base64 };
      })
    );
    batchResults.forEach(({ url, base64 }) => {
      urlToBase64.set(url, base64);
    });
  }
  
  // 应用转换结果
  blobUrlTasks.forEach((task) => {
    const base64 = urlToBase64.get(task.url);
    
    if (!base64) {
      console.warn(`⚠️ blob URL 转换失败，将移除或清空: ${task.url.substring(0, 50)}...`);
      // 根据类型处理失败情况
      if (task.type === 'img-src') {
        (task.element as HTMLImageElement).remove();
      } else if (task.type === 'style-background') {
        // 移除 background-image 属性
        const currentStyle = task.element.getAttribute('style') || '';
        const newStyle = currentStyle.replace(/background-image\s*:\s*url\([^)]*blob:[^)]*\)/gi, '');
        task.element.setAttribute('style', newStyle.trim());
      } else if (task.type === 'style-tag') {
        // 从 style 标签中移除该 blob URL
        const currentCss = task.element.textContent || '';
        const newCss = currentCss.replace(new RegExp(`url\\(${task.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'gi'), 'url()');
        task.element.textContent = newCss;
      }
      return;
    }
    
    // 应用转换
    if (task.type === 'img-src') {
      (task.element as HTMLImageElement).src = base64;
    } else if (task.type === 'style-background') {
      // 替换内联 style 中的 background-image
      const currentStyle = task.element.getAttribute('style') || '';
      const newStyle = currentStyle.replace(
        new RegExp(`url\\(${task.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'gi'),
        `url(${base64})`
      );
      task.element.setAttribute('style', newStyle);
    } else if (task.type === 'style-tag') {
      // 替换 <style> 标签中的 blob URL
      const currentCss = task.element.textContent || '';
      const newCss = currentCss.replace(
        new RegExp(`url\\(${task.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'gi'),
        `url(${base64})`
      );
      task.element.textContent = newCss;
    }
  });
  
  console.log(`✅ 所有 blob URL 转换完成（成功: ${urlToBase64.size}/${uniqueUrls.length}）`);
  
  // 最终验证：检查是否还有遗漏的 blob URL
  const finalHtml = clone.innerHTML;
  const remainingBlobs = finalHtml.match(/blob:/gi);
  if (remainingBlobs) {
    console.warn(
      `⚠️ 警告：转换后仍发现 ${remainingBlobs.length} 个 blob URL！`,
      '可能存在于未扫描的位置（如 data-* 属性、JavaScript 生成的动态内容等）'
    );
    // 输出部分 HTML 以便调试
    const blobIndex = finalHtml.indexOf('blob:');
    if (blobIndex !== -1) {
      const context = finalHtml.substring(Math.max(0, blobIndex - 100), blobIndex + 200);
      console.warn('发现 blob URL 的上下文:', context);
    }
  } else {
    console.log('✅ 验证通过：所有 blob URL 已成功转换');
  }
  
  return clone;
};

/**
 * 从 HTML 内容中提取标题（优先从 h1 标签）
 */
const extractTitle = (htmlContent: string): string => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, 'text/html');
  const h1Element = doc.querySelector('h1');
  
  if (h1Element && h1Element.textContent) {
    // 清理标题文本，移除特殊字符，保留中英文、数字、空格、下划线
    return h1Element.textContent.trim().replace(/[^\w\s\u4e00-\u9fa5]/g, '_');
  }
  
  return '会议纪要';
};

/**
 * 生成文件名：{标题}_{YYYYMMDD}.{扩展名}
 */
const generateFileName = (title: string, extension: 'pdf' | 'docx'): string => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const dateStr = `${year}${month}${day}`;
  
  return `${title}_${dateStr}.${extension}`;
};

/**
 * 为 Word 导出构建完整的 HTML 文档（包含样式）
 */
const buildWordHtml = (contentHtml: string): string => {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body {
      font-family: "Microsoft YaHei", "SimSun", Arial, sans-serif;
      font-size: 12pt;
      line-height: 1.6;
      color: #000;
      margin: 20px;
    }
    h1 {
      font-size: 18pt;
      font-weight: bold;
      margin-top: 20px;
      margin-bottom: 12px;
    }
    h2 {
      font-size: 16pt;
      font-weight: bold;
      margin-top: 16px;
      margin-bottom: 10px;
    }
    h3 {
      font-size: 14pt;
      font-weight: bold;
      margin-top: 12px;
      margin-bottom: 8px;
    }
    p {
      margin: 8px 0;
    }
    ul, ol {
      margin: 8px 0;
      padding-left: 30px;
    }
    li {
      margin: 4px 0;
    }
    table {
      border-collapse: collapse;
      width: 100%;
      margin: 12px 0;
    }
    th, td {
      border: 1px solid #000;
      padding: 8px;
      text-align: left;
    }
    th {
      background-color: #f0f0f0;
      font-weight: bold;
    }
    strong {
      font-weight: bold;
    }
  </style>
</head>
<body>
${contentHtml}
</body>
</html>`;
};

export interface UseExportReturn {
  exportToPDF: (targetRef: React.RefObject<HTMLElement>) => Promise<void>;
  exportToWord: (targetRef: React.RefObject<HTMLElement>) => Promise<void>;
  isExporting: boolean;
}

/**
 * 导出功能 Hook
 * 提供 PDF 和 Word 导出功能
 */
export const useExport = (): UseExportReturn => {
  const [isExporting, setIsExporting] = useState(false);

  const exportToPDF = useCallback(async (targetRef: React.RefObject<HTMLElement>) => {
    if (!targetRef.current) {
      console.error('导出失败：未找到目标元素');
      alert('导出失败：未找到目标元素');
      return;
    }

    setIsExporting(true);

    try {
      const element = targetRef.current;
      const htmlContent = element.innerHTML;
      
      // 检查内容是否为空
      if (!htmlContent || htmlContent.trim().length === 0) {
        alert('导出失败：内容为空');
        setIsExporting(false);
        return;
      }

      // 调试：检查内容是否包含转义的 HTML
      const hasEscapedTags = htmlContent.includes('&lt;') || htmlContent.includes('&gt;');
      if (hasEscapedTags) {
        console.warn('⚠️ 警告：检测到转义的 HTML 标签，这可能导致 PDF 渲染失败');
        console.warn('转义标签示例:', htmlContent.substring(0, 200));
      }

      const title = extractTitle(htmlContent);
      const fileName = generateFileName(title, 'pdf');

      console.log('开始 PDF 导出...', { 
        fileName, 
        contentLength: htmlContent.length,
        hasEscapedTags,
        elementOffsetWidth: element.offsetWidth,
        elementOffsetHeight: element.offsetHeight
      });

      // 预处理：转换所有 blob URL 为 Base64
      console.log('预处理 DOM：转换 blob URL 图片...');
      const processedClone = await preprocessDomForExport(element);
      
      // 调试：检查处理后的内容
      const processedHtml = processedClone.innerHTML;
      console.log('预处理后的内容长度:', processedHtml.length);
      if (processedHtml.trim().length === 0) {
        console.error('❌ 错误：预处理后的内容为空！');
        alert('导出失败：预处理后的内容为空，请检查内容格式');
        setIsExporting(false);
        return;
      }

      // 配置 html2pdf 选项
      const options = {
        margin: [10, 10, 10, 10], // [top, right, bottom, left]
        filename: fileName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2, // 提高清晰度
          useCORS: true, // 允许跨域资源（关键：处理外部图片的 CORS 问题）
          allowTaint: false, // 不允许污染 canvas（安全）
          logging: true, // 开启日志（便于调试图片跨域问题）
          onclone: (clonedDoc: Document) => {
            // 移除打印时不需要的元素
            const noPrintElements = clonedDoc.querySelectorAll('.no-print');
            noPrintElements.forEach(el => el.remove());
          },
        },
        jsPDF: {
          unit: 'mm',
          format: 'a4',
          orientation: 'portrait',
        },
      };

      console.log('开始生成 PDF...');

      // html2canvas 需要元素在 DOM 中且可见才能正确渲染
      // 使用 visibility 和 position 来隐藏元素，而不是使用负坐标（可能导致渲染失败）
      const originalParent = element.parentElement;
      const originalNextSibling = element.nextSibling;
      const originalStyles = {
        position: processedClone.style.position,
        left: processedClone.style.left,
        top: processedClone.style.top,
        visibility: processedClone.style.visibility,
        width: processedClone.style.width,
        height: processedClone.style.height,
      };
      
      // 设置样式：保持在原位置但不可见，确保 html2canvas 能正确渲染
      processedClone.style.position = 'absolute';
      processedClone.style.left = '0';
      processedClone.style.top = '0';
      processedClone.style.visibility = 'hidden';
      processedClone.style.width = element.offsetWidth + 'px';
      processedClone.style.height = 'auto';
      document.body.appendChild(processedClone);

      try {
        // 使用 outputPdf('blob') 替代 save()，避免 html2pdf.js 内部生成 blob URL
        // 这样可以完全控制下载过程，避免混合内容问题
        const pdfBlob = await html2pdf()
          .set(options)
          .from(processedClone)
          .outputPdf('blob') as Blob;
        
        console.log('PDF 生成成功，开始下载...', { blobSize: pdfBlob.size });
        
        // 验证 PDF 大小，如果太小可能是渲染失败
        if (pdfBlob.size < 1000) {
          console.warn('⚠️ PDF 文件大小异常小，可能是渲染失败', { blobSize: pdfBlob.size });
        }
        
        // 使用原生下载方法（避免 file-saver 和 html2pdf.js 内部的 blob URL）
        const url = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        
        // 延迟清理，确保下载已开始
        setTimeout(() => {
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, 100);
        
        console.log('PDF 导出成功');
      } finally {
        // 恢复原始样式（如果元素还在 DOM 中）
        if (processedClone.parentElement) {
          Object.entries(originalStyles).forEach(([key, value]) => {
            if (value) {
              (processedClone.style as any)[key] = value;
            } else {
              (processedClone.style as any).removeProperty(key);
            }
          });
          document.body.removeChild(processedClone);
        }
      }

    } catch (error: any) {
      console.error('PDF 导出失败:', error);
      console.error('错误详情:', {
        message: error.message,
        stack: error.stack,
        name: error.name,
      });
      alert(`PDF 导出失败: ${error.message || '未知错误'}\n\n请查看浏览器控制台获取详细信息。`);
    } finally {
      setIsExporting(false);
    }
  }, []);

  const exportToWord = useCallback(async (targetRef: React.RefObject<HTMLElement>) => {
    if (!targetRef.current) {
      console.error('导出失败：未找到目标元素');
      alert('导出失败：未找到目标元素');
      return;
    }

    setIsExporting(true);

    try {
      const element = targetRef.current;
      const htmlContent = element.innerHTML;
      
      // 检查内容是否为空
      if (!htmlContent || htmlContent.trim().length === 0) {
        alert('导出失败：内容为空');
        setIsExporting(false);
        return;
      }

      const title = extractTitle(htmlContent);
      const fileName = generateFileName(title, 'docx');

      console.log('开始 Word 导出...', { fileName, contentLength: htmlContent.length });

      // 预处理：转换所有 blob URL 为 Base64（与 PDF 共享同一套逻辑）
      console.log('预处理 DOM：转换 blob URL 图片...');
      const processedClone = await preprocessDomForExport(element);

      // 获取处理后的 HTML 内容
      const processedHtml = processedClone.innerHTML;

      // 构建完整的 HTML 文档（包含样式和编码声明）
      const fullHtml = buildWordHtml(processedHtml);

      console.log('准备转换为 Word 文档...', { htmlLength: fullHtml.length });

      // 转换为 Word 文档
      const blob = await asBlob(fullHtml, {
        orientation: 'portrait',
        margins: {
          top: 1440, // 1 inch = 1440 twips
          right: 1440,
          bottom: 1440,
          left: 1440,
        },
      });

      console.log('Word 文档生成成功，开始下载...', { blobSize: blob.size });

      // 使用原生下载方法（替代 file-saver，避免 HTTP 环境下的安全限制）
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      
      // 延迟清理，确保下载已开始
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 100);
      
      console.log('Word 导出成功');
    } catch (error: any) {
      console.error('Word 导出失败:', error);
      console.error('错误详情:', {
        message: error.message,
        stack: error.stack,
        name: error.name,
      });
      alert(`Word 导出失败: ${error.message || '未知错误'}\n\n请查看浏览器控制台获取详细信息。`);
    } finally {
      setIsExporting(false);
    }
  }, []);

  return {
    exportToPDF,
    exportToWord,
    isExporting,
  };
};
