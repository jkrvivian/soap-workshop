import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Tauri expects this exact port (devUrl in tauri.conf.json).
  server: { port: 5173, strictPort: true },
})
