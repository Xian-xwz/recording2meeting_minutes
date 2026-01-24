import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import vercelApi from 'vite-plugin-vercel-api';

export default defineConfig(({ mode }) => {
    // Vite 会自动加载 .env.local 中以 VITE_ 开头的变量
    // 在代码中通过 import.meta.env.VITE_DASHSCOPE_API_KEY 访问
    
    const plugins = [react()];
    
    // 注意：当使用 `vercel dev` 时，不需要 vite-plugin-vercel-api 插件
    // 因为 vercel dev 会自动处理 /api 目录
    // 只有在使用 `npm run dev` (直接运行 vite) 时才需要这个插件
    // 如果使用 vercel dev，请注释掉下面的代码
    if (mode === 'development' && !process.env.VERCEL) {
      plugins.push(vercelApi({
        apiDir: 'api', // API 路由目录
        debugOptions: [
          'apiFiles',        // 记录用于 API 端点的文件
          'apiPath',         // 记录用于 API 的路径
          'apiRoutes',       // 记录为 Express 构建的路由
          'failedRouteImports', // 记录动态导入路由处理文件时遇到的错误
          'buildResults'     // 记录 esbuild 结果（使用 console.log）
        ],
      }));
    }
    
    return {
      server: {
        port: 3000,
        host: '0.0.0.0', // 监听所有 IP 地址，包括 172.16.30.102
        strictPort: true, // 如果端口被占用，退出而不是尝试下一个端口
      },
      plugins,
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
