import type { VercelRequest, VercelResponse } from '@vercel/node';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

/**
 * PDF 文档导出 API
 * 依据: puppeteer-core + @sparticuz/chromium 在 Vercel Serverless 环境中生成 PDF
 * 
 * 职责: 接收 HTML 内容，使用无头浏览器渲染并转换为 PDF 格式
 * 
 * 请求: POST /api/export-pdf
 * Body: { htmlContent: string, title?: string, fileName?: string }
 * 
 * 响应: PDF 二进制流（Content-Type: application/pdf）
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const { htmlContent, title = '会议纪要', fileName } = req.body;

    if (!htmlContent) {
      return res.status(400).json({ error: 'Missing htmlContent' });
    }

    console.log(`[PDF 导出 API] 开始生成: ${title}`);

    // 1. 启动服务器端的无头浏览器
    // @sparticuz/chromium 会自动寻找适合当前环境的可执行文件
    // 在 Vercel 环境中使用 chromium，本地开发环境使用系统 Chrome
    let browser;
    
    if (process.env.VERCEL || process.env.VERCEL_ENV) {
      // Vercel 生产环境：使用 @sparticuz/chromium
      browser = await puppeteer.launch({
        args: chromium.args,
        defaultViewport: chromium.defaultViewport,
        executablePath: await chromium.executablePath(),
        headless: chromium.headless,
      });
    } else {
      // 本地开发环境：尝试使用系统 Chrome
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
          '在 Vercel 环境中，@sparticuz/chromium 会自动下载。' +
          '在本地开发环境中，请确保已安装 Chrome 浏览器。'
        );
      }
      
      console.log(`[PDF 导出 API] 本地开发环境：使用系统 Chrome (${executablePath})`);
      browser = await puppeteer.launch({
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
        executablePath,
        headless: true,
        ignoreHTTPSErrors: true,
      });
    }

    try {
      const page = await browser.newPage();

      // 2. 设置页面内容
      // 重要：page.setContent() 不支持 waitUntil 参数
      // 使用 page.goto() 配合 data URL 来确保内容完全加载
      const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`;
      console.log('[PDF 导出 API] 开始加载 HTML 内容...');
      await page.goto(dataUrl, { 
        waitUntil: 'networkidle0',
        timeout: 30000 // 30 秒超时
      });
      console.log('[PDF 导出 API] HTML 内容加载完成');

      // 3. 等待字体加载完成（确保中文字体正确渲染）
      // document.fonts.ready 确保所有字体都已加载
      console.log('[PDF 导出 API] 等待字体加载...');
      await page.evaluateHandle('document.fonts.ready');
      // 额外等待一小段时间，确保渲染完成（特别是 Google Fonts）
      // 注意：page.waitForTimeout 在新版 Puppeteer 中已移除，使用 Node.js setTimeout
      await new Promise(resolve => setTimeout(resolve, 1000)); // 等待 1 秒，确保 Google Fonts 加载完成
      console.log('[PDF 导出 API] 字体加载完成，开始生成 PDF');

      // 4. 生成 PDF
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true, // 保留背景色
        margin: {
          top: '20mm',
          bottom: '20mm',
          left: '20mm',
          right: '20mm',
        },
        displayHeaderFooter: true,
        // 自定义页脚（显示页码）
        footerTemplate: `
          <div style="font-size: 10px; text-align: center; width: 100%; color: #999; font-family: Arial, sans-serif;">
            <span class="pageNumber"></span> / <span class="totalPages"></span>
          </div>
        `,
        headerTemplate: '<div></div>', // 空页眉，防止默认显示日期
      });

      // 检查生成的文件大小
      const fileSizeInMB = pdfBuffer.length / (1024 * 1024);
      console.log(`[PDF 导出 API] 生成成功，大小: ${(pdfBuffer.length / 1024).toFixed(2)} KB`);

      // 检查是否超过 Vercel 响应大小限制（4.5 MB）
      if (fileSizeInMB > 4.5) {
        console.error('[PDF 导出 API] 警告：生成的文件超过 Vercel 响应大小限制');
        return res.status(413).json({
          error: '文件过大',
          message: `生成的 PDF 文档 (${fileSizeInMB.toFixed(2)} MB) 超过 Vercel 响应大小限制 (4.5 MB)`,
          suggestion: '请减少文档内容或分批导出'
        });
      }

      // 4. 返回文件流
      // 重要：使用 res.end() 而不是 res.send() 来确保二进制数据不被序列化
      // res.send() 可能会将 Buffer 序列化为字符串，导致前端无法正确解析
      res.setHeader('Content-Type', 'application/pdf');
      
      // 优先使用传入的 fileName，否则使用 title
      const finalFileName = fileName || `${title}.pdf`;
      const encodedFilename = encodeURIComponent(finalFileName);
      res.setHeader('Content-Disposition', `attachment; filename="${encodedFilename}"; filename*=UTF-8''${encodedFilename}`);
      res.setHeader('Content-Length', pdfBuffer.length.toString());
      
      // 确保是 Node.js Buffer 类型，然后使用 res.end() 发送二进制数据
      const nodeBuffer = Buffer.isBuffer(pdfBuffer) ? pdfBuffer : Buffer.from(pdfBuffer);
      res.end(nodeBuffer);

    } finally {
      // 确保关闭浏览器，释放资源
      await browser.close();
    }

  } catch (error: any) {
    console.error('[PDF 导出 API] 生成失败:', error);
    return res.status(500).json({ 
      error: 'PDF Generation Failed', 
      message: error.message || '服务器内部错误' 
    });
  }
}
