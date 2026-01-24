import { useCallback, useState } from 'react';
import html2pdf from 'html2pdf.js';
import { asBlob } from 'html-docx-js-typescript';
import { saveAs } from 'file-saver';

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
 * 返回处理后的克隆 DOM 和是否发现 blob URL 的标志
 */
const preprocessDomForExport = async (element: HTMLElement): Promise<{ clone: HTMLElement; hasBlobUrls: boolean }> => {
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
      return { clone, hasBlobUrls: true };
    }
    return { clone, hasBlobUrls: false };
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
  
  return { clone, hasBlobUrls: true };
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
 * 清理 HTML 内容，移除可能导致 Word 导出问题的内联样式和属性
 * 
 * 优化策略：
 * 1. 移除所有内联 style 属性（样式统一在 <style> 标签中管理）
 * 2. 移除 class 属性（Word 不支持外部 CSS 类）
 * 3. 移除不必要的 data-* 属性
 * 4. 移除 <script> 标签（Word 不需要）
 * 
 * 这样做的原因：
 * - html-docx-js-typescript 使用 altchunks 功能，Word 对复杂 CSS 支持有限
 * - 内联样式可能导致格式错乱
 * - 统一的 <style> 标签样式更可靠
 */
const cleanHtmlForWord = (html: string): string => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  
  // 移除所有内联 style 属性（Word 对复杂 CSS 支持有限）
  // 样式将通过 <style> 标签统一管理
  const allElements = doc.querySelectorAll('*');
  allElements.forEach((el) => {
    const htmlEl = el as HTMLElement;
    
    // 移除所有内联 style 属性（样式已在 <style> 标签中定义）
    htmlEl.removeAttribute('style');
    
    // 移除 class 属性（Word 不支持外部 CSS 类）
    htmlEl.removeAttribute('class');
    htmlEl.removeAttribute('className');
    
    // 移除可能导致问题的 data-* 属性（保留必要的，如 data-src）
    const dataAttributes = Array.from(htmlEl.attributes)
      .filter(attr => attr.name.startsWith('data-') && attr.name !== 'data-src');
    dataAttributes.forEach(attr => htmlEl.removeAttribute(attr.name));
    
    // 清理空属性
    if (htmlEl.hasAttribute('id') && !htmlEl.getAttribute('id')) {
      htmlEl.removeAttribute('id');
    }
  });
  
  // 移除空的 <style> 标签（如果有）
  const styleTags = doc.querySelectorAll('style');
  styleTags.forEach(style => {
    if (!style.textContent || style.textContent.trim().length === 0) {
      style.remove();
    }
  });
  
  // 移除 <script> 标签（Word 不需要）
  const scriptTags = doc.querySelectorAll('script');
  scriptTags.forEach(script => script.remove());
  
  return doc.body.innerHTML;
};

/**
 * 为 Word 导出构建完整的 HTML 文档（包含样式）
 * 
 * 优化策略：
 * 1. 使用 Word 兼容的 CSS 属性（移除 border-radius、hover 等）
 * 2. 简化颜色值（使用 black、#0000ff 等简单值）
 * 3. 使用 pt 单位（Word 标准单位）
 * 4. 使用标准 HTML 结构（html-docx-js-typescript 会自动处理转换为 .docx）
 * 5. 移除可能导致问题的复杂样式和命名空间声明
 * 
 * 重要：html-docx-js-typescript 期望标准 HTML，不需要 Word 命名空间声明
 * 库会自动将 HTML 转换为真正的 .docx 二进制格式（ZIP 压缩包）
 */
const buildWordHtml = (contentHtml: string): string => {
  // 清理 HTML，移除可能导致问题的内联样式
  const cleanedHtml = cleanHtmlForWord(contentHtml);
  
  // 使用标准 HTML 结构，让 html-docx-js-typescript 自动处理转换
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <style>
    /* 基础样式 - Word 兼容 */
    body {
      font-family: "Microsoft YaHei", "SimSun", Arial, sans-serif;
      font-size: 12pt;
      line-height: 1.6;
      color: black;
      margin: 0;
      padding: 20px;
    }
    
    /* 标题样式 - 简化，移除不兼容的属性 */
    h1 {
      font-size: 24pt;
      font-weight: bold;
      margin-top: 20pt;
      margin-bottom: 12pt;
      color: black;
      /* 移除 border-bottom，Word 可能不支持 */
    }
    
    h2 {
      font-size: 18pt;
      font-weight: bold;
      margin-top: 16pt;
      margin-bottom: 10pt;
      color: black;
    }
    
    h3 {
      font-size: 14pt;
      font-weight: bold;
      margin-top: 12pt;
      margin-bottom: 8pt;
      color: black;
    }
    
    /* 段落样式 */
    p {
      margin-top: 8pt;
      margin-bottom: 8pt;
      line-height: 1.6;
      color: black;
    }
    
    /* 列表样式 */
    ul, ol {
      margin-top: 8pt;
      margin-bottom: 8pt;
      padding-left: 30pt;
    }
    
    li {
      margin-top: 4pt;
      margin-bottom: 4pt;
      color: black;
    }
    
    /* 表格样式 - 简化，使用 Word 兼容的属性 */
    table {
      border-collapse: collapse;
      width: 100%;
      margin: 12pt 0;
      border: 1pt solid #d0d0d0;
    }
    
    th, td {
      border: 1pt solid #d0d0d0;
      padding: 6pt;
      text-align: left;
      color: black;
    }
    
    th {
      background-color: #f0f0f0;
      font-weight: bold;
    }
    
    /* 强调文本 */
    strong {
      font-weight: bold;
    }
    
    /* 链接样式 - 移除 hover（Word 不支持） */
    a {
      color: #0000ff;
      text-decoration: underline;
    }
    
    /* 图片样式 */
    img {
      max-width: 100%;
      height: auto;
    }
  </style>
</head>
<body>
${cleanedHtml}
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

      console.log('[PDF 导出] 开始导出（方法：浏览器原生打印 window.print）...', { 
        method: 'window.print',
        contentLength: htmlContent.length
      });

      // 使用浏览器原生打印功能，这是生成高清 PDF 的最佳实践
      // 用户可以在打印预览中选择"另存为 PDF"
      // 打印样式已在 index.html 的 @media print 中定义，会隐藏 .no-print 元素
      window.print();
      
      console.log('[PDF 导出] 已打开打印预览，用户可以选择"另存为 PDF"');

    } catch (error: any) {
      console.error('[PDF 导出] 导出失败:', error);
      console.error('[PDF 导出] 错误详情:', {
        method: 'window.print',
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

      console.log('[Word 导出] 开始导出（方法：html-docx-js-typescript asBlob）...', { 
        method: 'html-docx-js-typescript',
        fileName, 
        contentLength: htmlContent.length 
      });

      // 预处理：转换所有 blob URL 为 Base64（与 PDF 共享同一套逻辑）
      const { clone: processedClone, hasBlobUrls } = await preprocessDomForExport(element);
      
      if (hasBlobUrls) {
        console.log('[Word 导出] 预处理完成：已转换 blob URL 图片为 Base64');
      } else {
        console.log('[Word 导出] 预处理完成：未发现 blob URL，跳过转换步骤');
      }

      // 获取处理后的 HTML 内容
      const processedHtml = processedClone.innerHTML;

      // 构建完整的 HTML 文档（包含样式和编码声明）
      const fullHtml = buildWordHtml(processedHtml);

      console.log('[Word 导出] 准备转换为 Word 文档...', { 
        htmlLength: fullHtml.length,
        library: 'html-docx-js-typescript'
      });

      // 转换为 Word 文档
      // 优化配置：使用更标准的边距（约 2.5cm = 1440 twips）
      const wordBlobResult = await asBlob(fullHtml, {
        orientation: 'portrait' as const,
        margins: {
          top: 1440,    // 1 inch = 1440 twips (约 2.5cm)
          right: 1440,
          bottom: 1440,
          left: 1440,
          header: 720,  // 0.5 inch (约 1.25cm)
          footer: 720,
          gutter: 0,    // 装订线
        },
      });

      // 在浏览器环境中，asBlob 应该返回 Blob 类型
      // 如果返回 Buffer（Node.js 环境），需要转换为 Blob
      let wordBlob: Blob;
      if (wordBlobResult instanceof Blob) {
        wordBlob = wordBlobResult;
      } else {
        // 如果是 Buffer，先转换为 ArrayBuffer，再创建 Blob
        const buffer = wordBlobResult as unknown as { buffer: ArrayBuffer; byteLength: number };
        const arrayBuffer = buffer.buffer.slice(buffer.buffer.byteLength - buffer.byteLength, buffer.buffer.byteLength);
        wordBlob = new Blob([arrayBuffer], { 
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' 
        });
      }

      // 验证生成的 blob 类型（调试用）
      console.log('[Word 导出] Word 文档生成成功，开始下载...', { 
        fileSize: wordBlob.size,
        fileName,
        blobType: wordBlob.type,
        blobConstructor: wordBlob.constructor.name
      });

      // 验证：检查是否是真正的 .docx blob（应该是 application/vnd.openxmlformats-officedocument.wordprocessingml.document）
      // 如果不是，说明库可能有问题，手动设置正确的 MIME 类型
      if (!wordBlob.type || !wordBlob.type.includes('wordprocessingml')) {
        console.warn('[Word 导出] 警告：生成的 blob 类型可能不正确:', wordBlob.type);
        console.warn('[Word 导出] 尝试手动设置正确的 MIME 类型');
        // 如果类型不正确，手动创建新的 Blob 并设置正确的 MIME 类型
        const correctedBlob = new Blob([await wordBlob.arrayBuffer()], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        });
        saveAs(correctedBlob, fileName);
      } else {
        // 使用 file-saver 库下载文件（确保正确的 MIME 类型和文件格式）
        // html-docx-js-typescript 返回的是真正的 .docx Blob，file-saver 能正确处理
        saveAs(wordBlob, fileName);
      }
      
      console.log('[Word 导出] 导出成功', { method: 'html-docx-js-typescript' });
    } catch (error: any) {
      console.error('[Word 导出] 导出失败:', error);
      console.error('[Word 导出] 错误详情:', {
        method: 'html-docx-js-typescript',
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
