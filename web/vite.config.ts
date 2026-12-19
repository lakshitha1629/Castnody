import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// `npm run dev` talks to the Compose stack started with `./install.sh local`.
const stack = 'http://localhost:8080'

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': stack, '/hls': stack } },
})
