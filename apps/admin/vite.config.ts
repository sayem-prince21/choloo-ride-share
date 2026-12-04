import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In development the admin calls /api/v1/... on its own origin; Vite forwards it to the API.
    proxy: { '/api': 'http://localhost:3000' },
  },
})
