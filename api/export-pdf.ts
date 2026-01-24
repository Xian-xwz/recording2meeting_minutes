import type { VercelRequest, VercelResponse } from '@vercel/node';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium-min';

/**
 * PDF 文档导出 API
 * 依据: puppeteer-core + @sparticuz/chromium-min 在 Vercel Serverless 环境中生成 PDF
 * 
 * 职责: 接收 HTML 内容，使用无头浏览器渲染并转换为 PDF 格式
 * 
 * 请求: POST /api/export-pdf
 * Body: { htmlContent: string, fileName?: string }
 * 
 * 响应: PDF 二进制流（Content-Type: application/pdf）
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  // 1. 只允许 POST 请求
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { htmlContent, fileName } = req.body;

    if (!htmlContent) {
      return res.status(400).json({ error: '缺少 htmlContent 参数' });
    }

    // 检查 HTML 内容大小（Vercel 限制 4.5 MB）
    const htmlSizeInMB = Buffer.byteLength(htmlContent, 'utf8') / (1024 * 1024);
    if (htmlSizeInMB > 4) {
      console.warn(`[PDF 导出 API] HTML 内容较大: ${htmlSizeInMB.toFixed(2)} MB，可能接近 Vercel 限制`);
    }

    console.log('[PDF 导出 API] 开始生成 PDF 文档...', {
      htmlSize: `${htmlSizeInMB.toFixed(2)} MB`,
      hasFileName: !!fileName
    });

    // 2. 启动无头浏览器
    // 在 Vercel 环境中使用 chromium-min，本地开发环境可能需要不同的配置
    let browser;
    try {
      // 尝试使用 chromium-min（适用于 Vercel Serverless）
      browser = await puppeteer.launch({
        args: chromium.args,
        defaultViewport: chromium.defaultViewport,
        executablePath: await chromium.executablePath(),
        headless: chromium.headless,
        ignoreHTTPSErrors: true,
      });
    } catch (error: any) {
      // 如果在本地环境失败，尝试使用系统 Chrome（如果可用）
      // 注意：这仅用于本地开发测试，Vercel 环境会使用上面的配置
      if (process.env.VERCEL_ENV) {
        // 在 Vercel 环境中，如果失败应该抛出错误
        throw error;
      }
      
      console.warn('[PDF 导出 API] 使用 chromium-min 失败，尝试使用系统 Chrome...');
      // 本地开发环境：尝试使用系统 Chrome
      // Windows: C:\Program Files\Google\Chrome\Application\chrome.exe
      // macOS: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
      // Linux: /usr/bin/google-chrome 或 /usr/bin/chromium-browser
      const possiblePaths = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium-browser',
      ];
      
      let executablePath: string | undefined;
      for (const path of possiblePaths) {
        try {
          const fs = await import('fs');
          if (fs.existsSync(path)) {
            executablePath = path;
            break;
          }
        } catch {
          // 继续尝试下一个路径
        }
      }
      
      if (!executablePath) {
        throw new Error(
          '无法找到 Chrome/Chromium 可执行文件。' +
          '在 Vercel 环境中，chromium-min 会自动下载。' +
          '在本地开发环境中，请确保已安装 Chrome 浏览器。'
        );
      }
      
      browser = await puppeteer.launch({
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
        executablePath,
        headless: true,
        ignoreHTTPSErrors: true,
      });
    }

    try {
      // 3. 创建新页面
      const page = await browser.newPage();

      // 4. 设置页面内容
      // 使用 data URL 方式加载 HTML，确保 Base64 图片能正确显示
      await page.setContent(htmlContent, {
        waitUntil: 'networkidle0', // 等待所有资源加载完成
      });

      // 5. 生成 PDF
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true, // 包含背景颜色和图片
        margin: {
          top: '20mm',
          right: '15mm',
          bottom: '20mm',
          left: '15mm',
        },
        preferCSSPageSize: false, // 使用 format 而非 CSS 页面大小
      });

      // 检查生成的文件大小
      const fileSizeInMB = pdfBuffer.length / (1024 * 1024);
      console.log('[PDF 导出 API] PDF 文档生成成功', {
        fileSize: `${fileSizeInMB.toFixed(2)} MB`,
        bufferType: pdfBuffer.constructor.name
      });

      // 检查是否超过 Vercel 响应大小限制（4.5 MB）
      if (fileSizeInMB > 4.5) {
        console.error('[PDF 导出 API] 警告：生成的文件超过 Vercel 响应大小限制');
        return res.status(413).json({
          error: '文件过大',
          message: `生成的 PDF 文档 (${fileSizeInMB.toFixed(2)} MB) 超过 Vercel 响应大小限制 (4.5 MB)`,
          suggestion: '请减少文档内容或分批导出'
        });
      }

      // 6. 设置响应头
      const safeFileName = fileName 
        ? encodeURIComponent(fileName) 
        : `会议纪要_${new Date().toISOString().split('T')[0]}.pdf`;
      
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${safeFileName}`);
      res.setHeader('Content-Length', pdfBuffer.length.toString());
      
      // 7. 返回二进制流
      res.send(pdfBuffer);
      console.log('[PDF 导出 API] PDF 文档已发送给客户端');

    } finally {
      // 确保关闭浏览器，释放资源
      await browser.close();
    }

  } catch (error: any) {
    console.error('[PDF 导出 API] PDF 生成失败:', error);
    console.error('[PDF 导出 API] 错误详情:', {
      message: error.message,
      stack: error.stack,
      name: error.name,
    });
    
    return res.status(500).json({
      error: 'PDF 文档生成失败',
      message: error.message || '未知错误',
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
}
