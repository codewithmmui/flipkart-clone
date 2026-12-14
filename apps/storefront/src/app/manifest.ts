import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Kartzy (demo marketplace)', short_name: 'Kartzy', description: 'Independent demo e-commerce marketplace', start_url: '/', scope: '/', display: 'standalone',
    background_color: '#f1f3f6', theme_color: '#2874F0', orientation: 'portrait',
    icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  };
}
