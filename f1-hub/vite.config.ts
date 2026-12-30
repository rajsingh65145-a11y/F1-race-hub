import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function validateProductionApiUrl(apiUrl: string | undefined): void {
  const trimmed = (apiUrl ?? '').trim();
  if (!trimmed) {
    throw new Error(
      'Production build failed: VITE_API_BASE_URL is required in production. Set VITE_API_BASE_URL to your backend origin (e.g. https://api.example.com).'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      `Production build failed: VITE_API_BASE_URL ("${trimmed}") is not a valid URL.`
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      'Production build failed: VITE_API_BASE_URL must use http:// or https://.'
    );
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  if (command === 'build' && mode === 'production') {
    const env = loadEnv(mode, process.cwd(), 'VITE_');
    const apiUrl = env.VITE_API_BASE_URL || process.env.VITE_API_BASE_URL;
    validateProductionApiUrl(apiUrl);
  }

  return {
    plugins: [react()],
  };
});
