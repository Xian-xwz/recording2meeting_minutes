/**
 * 获取 DashScope API Key
 * 处理 Vercel CLI 可能添加的引号
 */
export function getDashScopeApiKey(): string {
  let apiKey = process.env.DASHSCOPE_API_KEY;
  if (!apiKey) {
    throw new Error('DASHSCOPE_API_KEY 未配置');
  }
  // 移除首尾的引号（Vercel CLI 可能会添加引号）
  apiKey = apiKey.replace(/^["']|["']$/g, '');
  return apiKey;
}
