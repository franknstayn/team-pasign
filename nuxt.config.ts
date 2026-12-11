export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  modules: ['@nuxt/ui'],
  app: {
    head: { title: 'Team PaSign' }
  },
  css: ['~/assets/css/main.css'],
  devtools: { enabled: false },
  runtimeConfig: {
    adminPassword: '',   // NUXT_ADMIN_PASSWORD
    sessionSecret: '',   // NUXT_SESSION_SECRET
    dataDir: './data',   // NUXT_DATA_DIR (local/Docker only)
    // 'netlify-blobs' when built on Netlify, otherwise local disk. Override with NUXT_FILE_STORAGE.
    fileStorage: process.env.NETLIFY ? 'netlify-blobs' : 'fs',
    public: {
      publicUrl: '',     // NUXT_PUBLIC_PUBLIC_URL (used to build signing links)
      // Netlify functions cap request bodies at about 6 MB, so keep PDF uploads well under that there.
      maxUploadMb: process.env.NETLIFY ? 4 : 25 // NUXT_PUBLIC_MAX_UPLOAD_MB
    }
  },
  nitro: {
    experimental: { tasks: false }
  },
  vite: {
    optimizeDeps: { include: ['signature_pad'] }
  }
})
