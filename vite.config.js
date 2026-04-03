import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/windy-api': {
        target: 'https://api.windy.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/windy-api/, ''),
      },
      '/511-api': {
        target: 'https://511ny.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/511-api/, ''),
      },
      '/cable-api': {
        target: 'https://www.submarinecablemap.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/cable-api/, ''),
        headers: {
          'Referer': 'https://www.submarinecablemap.com/',
          'Origin': 'https://www.submarinecablemap.com',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json',
        },
      },
      '/rainviewer': {
        target: 'https://api.rainviewer.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/rainviewer/, ''),
      },
      '/nws': {
        target: 'https://api.weather.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/nws/, ''),
        headers: { 'User-Agent': 'GEOINT-Globe/1.0 (educational project)' },
      },
      '/blitzortung': {
        target: 'https://data.blitzortung.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/blitzortung/, ''),
      },
      '/nhc': {
        target: 'https://www.nhc.noaa.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/nhc/, ''),
      },
      '/spc': {
        target: 'https://www.spc.noaa.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/spc/, ''),
      },
      '/openmeteo': {
        target: 'https://api.open-meteo.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/openmeteo/, ''),
      },
      '/poweroutage': {
        target: 'https://api.poweroutage.us',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/poweroutage/, ''),
        logLevel: 'debug',
      },
      '/opensky': {
        target: 'https://opensky-network.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/opensky/, ''),
      },
      '/overpass': {
        target: 'https://overpass-api.de',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/overpass/, ''),
      },
      '/tilecache': {
        target: 'https://tilecache.rainviewer.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/tilecache/, ''),
      },
    },
  },
});
