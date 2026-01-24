import { useCallback, useState } from 'react';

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
/**
 * 清理 HTML 内容，用于 PDF 导出
 * 
 * PDF 导出策略（与 Word 不同）：
 * 1. 保留内联样式（Puppeteer 可以正确处理）
 * 2. 只移除 <script> 标签（避免执行 JavaScript）
 * 3. 保留 class 属性（CSS 样式可能需要）
 * 4. 保留 data-* 属性（可能包含重要信息）
 * 
 * 这样做的原因：
 * - Puppeteer 使用真实浏览器渲染，支持完整的 CSS
 * - 内联样式有助于保持原始格式
 * - 过度清理可能导致样式丢失
 */
const cleanHtmlForPdf = (html: string): string => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  
  // 只移除 <script> 标签（避免执行 JavaScript，PDF 不需要）
  const scriptTags = doc.querySelectorAll('script');
  scriptTags.forEach(script => script.remove());
  
  return doc.body.innerHTML;
};

/**
 * 构建 PDF 导出的完整 HTML 文档
 */
const buildPdfHtml = (contentHtml: string): string => {
  // 清理 HTML（PDF 导出不需要过度清理）
  const cleanedHtml = cleanHtmlForPdf(contentHtml);
  
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- 引入 Google Fonts 的 Noto Sans SC（支持中文） -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;700&display=swap" rel="stylesheet">
  <style>
    /* PDF 导出样式 */
    @page {
      size: A4;
      margin: 20mm 15mm;
    }
    
    body {
      /* 优先使用 Noto Sans SC（Google Fonts），支持中文 */
      /* 如果字体加载失败，回退到系统字体 */
      font-family: "Noto Sans SC", "Microsoft YaHei", "SimSun", Arial, sans-serif;
      font-size: 12pt;
      line-height: 1.6;
      color: #000;
      margin: 0;
      padding: 0;
    }
    
    /* 标题样式 */
    h1 {
      font-size: 24pt;
      font-weight: bold;
      margin-top: 20pt;
      margin-bottom: 12pt;
      color: #000;
      page-break-after: avoid;
    }
    
    h2 {
      font-size: 18pt;
      font-weight: bold;
      margin-top: 16pt;
      margin-bottom: 10pt;
      color: #000;
      page-break-after: avoid;
    }
    
    h3 {
      font-size: 14pt;
      font-weight: bold;
      margin-top: 12pt;
      margin-bottom: 8pt;
      color: #000;
      page-break-after: avoid;
    }
    
    /* 段落样式 */
    p {
      margin-top: 8pt;
      margin-bottom: 8pt;
      line-height: 1.6;
      color: #000;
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
      color: #000;
    }
    
    /* 表格样式 */
    table {
      border-collapse: collapse;
      width: 100%;
      margin: 12pt 0;
      border: 1pt solid #d0d0d0;
      page-break-inside: avoid;
    }
    
    th, td {
      border: 1pt solid #d0d0d0;
      padding: 6pt;
      text-align: left;
      color: #000;
    }
    
    th {
      background-color: #f0f0f0;
      font-weight: bold;
    }
    
    /* 强调文本 */
    strong {
      font-weight: bold;
    }
    
    /* 链接样式 */
    a {
      color: #0000ff;
      text-decoration: underline;
    }
    
    /* 图片样式 */
    img {
      max-width: 100%;
      height: auto;
      page-break-inside: avoid;
    }
    
    /* 避免在元素中间分页 */
    p, li, div {
      page-break-inside: avoid;
    }
  </style>
</head>
<body>
${cleanedHtml}
</body>
</html>`;
};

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

      const title = extractTitle(htmlContent);
      const fileName = generateFileName(title, 'pdf');

      console.log('[PDF 导出] 开始导出（方法：Vercel API + puppeteer）...', { 
        method: 'api/export-pdf',
        fileName,
        contentLength: htmlContent.length
      });

      // 预处理：转换所有 blob URL 为 Base64（与 Word 共享同一套逻辑）
      const { clone: processedClone, hasBlobUrls } = await preprocessDomForExport(element);
      
      if (hasBlobUrls) {
        console.log('[PDF 导出] 预处理完成：已转换 blob URL 图片为 Base64');
      } else {
        console.log('[PDF 导出] 预处理完成：未发现 blob URL，跳过转换步骤');
      }

      // 获取处理后的 HTML 内容
      const processedHtml = processedClone.innerHTML;

      // 构建完整的 HTML 文档（包含样式和编码声明）
      const fullHtml = buildPdfHtml(processedHtml);

      console.log('[PDF 导出] 准备发送到后端 API 生成 PDF 文档...', { 
        htmlLength: fullHtml.length,
        apiEndpoint: '/api/export-pdf'
      });

      // 调用 Vercel API 端点生成 PDF 文档
      // 服务端使用 puppeteer 生成高质量的 PDF 文件
      const response = await fetch('/api/export-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          htmlContent: fullHtml,
          title: title, // 传递标题，用于页眉页脚
          fileName: fileName, // 传递文件名，API 会处理 URL 编码
        }),
      });

      if (!response.ok) {
        // 尝试解析错误信息
        let errorMessage = `HTTP ${response.status}`;
        try {
          const errorData = await response.json();
          errorMessage = errorData.message || errorData.error || errorMessage;
        } catch {
          // 如果响应不是 JSON，使用状态文本
          errorMessage = response.statusText || errorMessage;
        }
        throw new Error(errorMessage);
      }

      // 接收二进制流并触发下载
      const blob = await response.blob();
      
      console.log('[PDF 导出] PDF 文档生成成功，开始下载...', { 
        fileSize: blob.size,
        fileName,
        blobType: blob.type
      });

      // 使用原生下载方法
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      
      // 获取文件名（优先从响应头获取，否则使用传入的 fileName）
      const disposition = response.headers.get('Content-Disposition');
      let finalFileName = fileName;
      if (disposition && disposition.includes('filename*=')) {
        try {
          finalFileName = decodeURIComponent(disposition.split("filename*=UTF-8''")[1]);
        } catch {
          // 如果解析失败，使用默认文件名
          finalFileName = fileName;
        }
      }
      
      a.download = finalFileName; // 浏览器会自动处理文件名编码
      document.body.appendChild(a);
      a.click();
      
      // 延迟清理，确保下载已开始
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 100);
      
      console.log('[PDF 导出] 导出成功', { method: 'api/export-pdf' });
    } catch (error: any) {
      console.error('[PDF 导出] 导出失败:', error);
      console.error('[PDF 导出] 错误详情:', {
        method: 'api/export-pdf',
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

      console.log('[Word 导出] 开始导出（方法：Vercel API + html-to-docx）...', { 
        method: 'api/export-docx',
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

      console.log('[Word 导出] 准备发送到后端 API 生成 Word 文档...', { 
        htmlLength: fullHtml.length,
        apiEndpoint: '/api/export-docx'
      });

      // 调用 Vercel API 端点生成 Word 文档
      // 服务端使用 html-to-docx 生成真正的 .docx 文件，兼容所有 Word 阅读器
      const response = await fetch('/api/export-docx', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          htmlContent: fullHtml,
          fileName: fileName, // 传递文件名，API 会处理 URL 编码
        }),
      });

      if (!response.ok) {
        // 尝试解析错误信息
        let errorMessage = `HTTP ${response.status}`;
        try {
          const errorData = await response.json();
          errorMessage = errorData.message || errorData.error || errorMessage;
        } catch {
          // 如果响应不是 JSON，使用状态文本
          errorMessage = response.statusText || errorMessage;
        }
        throw new Error(errorMessage);
      }

      // 接收二进制流并触发下载
      const blob = await response.blob();
      
      console.log('[Word 导出] Word 文档生成成功，开始下载...', { 
        fileSize: blob.size,
        fileName,
        blobType: blob.type
      });

      // 使用原生下载方法（file-saver 可能在某些环境下有问题）
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName; // 浏览器会自动处理文件名编码
      document.body.appendChild(a);
      a.click();
      
      // 延迟清理，确保下载已开始
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 100);
      
      console.log('[Word 导出] 导出成功', { method: 'api/export-docx' });
    } catch (error: any) {
      console.error('[Word 导出] 导出失败:', error);
      console.error('[Word 导出] 错误详情:', {
        method: 'api/export-docx',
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
