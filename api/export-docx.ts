import type { VercelRequest, VercelResponse } from '@vercel/node';
import HTMLtoDOCX from 'html-to-docx';

/**
 * Word 文档导出 API
 * 依据: html-to-docx 库在 Node.js 环境中更稳定，生成标准 .docx 文件
 * 
 * 职责: 接收 HTML 内容，转换为 .docx 格式并返回二进制流
 * 
 * 请求: POST /api/export-docx
 * Body: { htmlContent: string, fileName?: string }
 * 
 * 响应: .docx 二进制流（Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document）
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
      console.warn(`HTML 内容较大: ${htmlSizeInMB.toFixed(2)} MB，可能接近 Vercel 限制`);
    }

    console.log('[Word 导出 API] 开始生成 Word 文档...', {
      htmlSize: `${htmlSizeInMB.toFixed(2)} MB`,
      hasFileName: !!fileName
    });

    // 2. 核心转换逻辑（Node.js 环境下非常稳健）
    // html-to-docx 在服务端生成真正的 .docx 文件，兼容所有 Word 阅读器
    const fileBuffer = await HTMLtoDOCX(
      htmlContent,
      null, // 无页眉
      {
        table: { row: { cantSplit: true } }, // 表格行不跨页
        footer: false, // 不使用页脚
        pageNumber: false, // 不显示页码
        font: 'SimSun', // 指定中文字体（宋体），防止中文乱码
        fontSize: 24, // 12pt = 24 HIP (Half of point)
        title: '会议纪要', // 文档属性标题
        orientation: 'portrait', // 纵向
        margins: {
          top: 1440,    // 1 inch = 1440 twips (约 2.5cm)
          right: 1440,
          bottom: 1440,
          left: 1440,
          header: 720,  // 0.5 inch (约 1.25cm)
          footer: 720,
          gutter: 0,    // 装订线
        },
      },
      null  // 无页脚
    );

    // 检查生成的文件大小
    const fileSizeInMB = fileBuffer.length / (1024 * 1024);
    console.log('[Word 导出 API] Word 文档生成成功', {
      fileSize: `${fileSizeInMB.toFixed(2)} MB`,
      bufferType: fileBuffer.constructor.name
    });

    // 检查是否超过 Vercel 响应大小限制（4.5 MB）
    if (fileSizeInMB > 4.5) {
      console.error('[Word 导出 API] 警告：生成的文件超过 Vercel 响应大小限制');
      return res.status(413).json({
        error: '文件过大',
        message: `生成的 Word 文档 (${fileSizeInMB.toFixed(2)} MB) 超过 Vercel 响应大小限制 (4.5 MB)`,
        suggestion: '请减少文档内容或分批导出'
      });
    }

    // 3. 设置响应头，告诉浏览器这是一个 Word 文件
    const safeFileName = fileName 
      ? encodeURIComponent(fileName) 
      : `会议纪要_${new Date().toISOString().split('T')[0]}.docx`;
    
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${safeFileName}`);
    res.setHeader('Content-Length', fileBuffer.length.toString());
    
    // 4. 返回二进制流
    // 重要：使用 res.end() 而不是 res.send() 来确保二进制数据不被序列化
    // res.send() 可能会将 Buffer 序列化为字符串，导致前端无法正确解析
    const nodeBuffer = Buffer.isBuffer(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer);
    res.end(nodeBuffer);
    console.log('[Word 导出 API] Word 文档已发送给客户端');

  } catch (error: any) {
    console.error('[Word 导出 API] Word 生成失败:', error);
    console.error('[Word 导出 API] 错误详情:', {
      message: error.message,
      stack: error.stack,
      name: error.name,
    });
    
    return res.status(500).json({
      error: 'Word 文档生成失败',
      message: error.message || '未知错误',
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
}
