import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const ontologyDir = resolve(__dirname, '../TOPSWIM_ANNOTATION_ONTOLOGY_v1.0')
const mediaPipeWasmDir = resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm')

function ontologySingleSource(): Plugin {
  return {
    name: 'topswim-ontology-single-source',
    configureServer(server) {
      server.middlewares.use('/ontology', (request, response, next) => {
        const pathname = request.url?.split('?')[0].replace(/^\/+/, '')
        if (!pathname || pathname.includes('..')) return next()
        const filename = resolve(ontologyDir, pathname)
        if (!existsSync(filename)) return next()
        response.statusCode = 200
        response.end(readFileSync(filename))
      })
      server.middlewares.use('/mediapipe-wasm', (request, response, next) => {
        const pathname = request.url?.split('?')[0].replace(/^\/+/, '')
        if (!pathname || pathname.includes('..')) return next()
        const filename = resolve(mediaPipeWasmDir, pathname)
        if (!existsSync(filename)) return next()
        response.statusCode = 200
        response.setHeader(
          'Content-Type',
          filename.endsWith('.wasm') ? 'application/wasm' : 'text/javascript; charset=utf-8',
        )
        response.end(readFileSync(filename))
      })
    },
    closeBundle() {
      cpSync(ontologyDir, resolve(__dirname, 'dist/ontology'), { recursive: true })
      cpSync(
        mediaPipeWasmDir,
        resolve(__dirname, 'dist/mediapipe-wasm'),
        { recursive: true },
      )
      cpSync(resolve(__dirname, 'vercel.json'), resolve(__dirname, 'dist/vercel.json'))
      cpSync(resolve(__dirname, 'dist/index.html'), resolve(__dirname, 'dist/404.html'))
      mkdirSync(resolve(__dirname, 'dist/express/report'), { recursive: true })
      cpSync(resolve(__dirname, 'dist/index.html'), resolve(__dirname, 'dist/express/index.html'))
      cpSync(
        resolve(__dirname, 'dist/index.html'),
        resolve(__dirname, 'dist/express/report/index.html'),
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [vue(), ontologySingleSource()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        videoReview: resolve(__dirname, 'video-review.html'),
      },
    },
  },
  server: {
    host: '127.0.0.1',
    fs: {
      // The project directory contains ":"; Vite's allow-list parser treats
      // it as a path separator. Keep the development server loopback-only.
      strict: false,
    },
  },
  preview: {
    host: '127.0.0.1',
  },
})
