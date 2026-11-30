// Production-only replacement: Vercel calls the public HTTPS backend.
// Local development keeps api.config.ts; Docker has its own same-origin replacement.
export const API_CONFIG = {
  baseUrl: 'https://api.tnenglish.cyou',
  withCredentials: true,
} as const;
