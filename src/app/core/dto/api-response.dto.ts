// API envelope dùng chung cho toàn bộ response từ backend Spring Boot.
export interface ApiResponse<T> {
  message: string;
  data?: T;
  code: number;
}
