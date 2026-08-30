// DTO khớp 1-1 với endpoint /auth/* của backend.
// Domain model (User profile, Role...) đặt ở core/models/.

export interface RegisterRequest {
  email: string;
  password: string;
  userName: string;
}

export interface RegisterResponse {
  id: string;
  userName: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface TokenResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}
