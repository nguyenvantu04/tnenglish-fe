// =====================================================================================
// CẤU HÌNH API CHO FE
//
// CHỈ CẦN COMMENT/BỎ COMMENT 1 TRONG 2 DÒNG baseUrl BÊN DƯỚI.
// =====================================================================================

// --- [1] LOCAL: backend chạy bằng docker compose trên máy này ---
// const baseUrl = 'http://localhost:8080';

// --- [2] PRODUCTION: backend public qua Cloudflare Tunnel tại subdomain api ---
const baseUrl = 'https://api.tnenglish.cyou';

export const API_CONFIG = {
  baseUrl,
  withCredentials: true,
} as const;
