import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'fs'
import path from 'path'

let fileApiKey = '';
try {
  const keyPath = path.resolve(process.cwd(), 'api.key');
  if (fs.existsSync(keyPath)) {
    fileApiKey = fs.readFileSync(keyPath, 'utf-8').trim();
  }
} catch (e) {}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  define: {
    __FILE_API_KEY__: JSON.stringify(fileApiKey),
  }
})
