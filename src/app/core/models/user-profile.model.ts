// Domain model — user profile lấy về từ GET /user/me.
// Khác với DTO ở chỗ: model là biểu diễn nội bộ FE (sau này có thể tự thêm field
// derived như displayName, initials...). DTO là shape thô từ API.

import { Level } from './level.model';
import { Role } from './role.model';

export interface UserProfile {
  email: string;
  userName: string;
  avatarUrl?: string;
  level?: Level;
  role: Role;
}
