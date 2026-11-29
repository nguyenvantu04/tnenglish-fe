// Docker-only replacement: same-origin Nginx proxy; dev configuration is unchanged.
// Absolute origin keeps the existing HTTP→WebSocket conversion correct.
export const API_CONFIG = {
  baseUrl: window.location.origin + '/api',
  withCredentials: true,
} as const;
