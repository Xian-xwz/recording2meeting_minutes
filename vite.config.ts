import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import vercelApi from 'vite-plugin-vercel-api';

export default defineConfig(({ mode }) => {
    // Vite 会自动加载 .env.local 中以 VITE_ 开头的变量
    // 在代码中通过 import.meta.env.VITE_DASHSCOPE_API_KEY 访问
    
    const plugins = [react()];
    
    // 本地开发时启用 API 路由支持
    if (mode === 'development') {
      plugins.push(vercelApi({
        apiDir: 'api', // API 路由目录
      }));
    }
    
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins,
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
