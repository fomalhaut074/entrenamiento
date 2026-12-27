import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // GitHub Pages publica la app dentro de /entrenamiento/, no en la raíz.
  base: '/entrenamiento/',
  plugins: [
    react(),
    VitePWA({
      // "prompt": una versión nueva espera a que la aceptes; nunca recarga a media sesión.
      registerType: 'prompt',
      workbox: { globPatterns: ['**/*.{js,css,html,png,woff2}'] },
      manifest: {
        name: 'Entrenamiento',
        short_name: 'Entreno',
        description: 'Registro de fuerza e hipertrofia que funciona sin internet',
        lang: 'es-MX',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#a8e8a6',
        background_color: '#ffffff',
        icons: [
          { src: 'icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icono-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      }
    })
  ],
  test: { include: ['src/**/*.test.ts'] }
});
