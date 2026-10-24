import { inject, Injectable } from '@angular/core';
import { Client, IMessage } from '@stomp/stompjs';
import { BehaviorSubject, filter, Observable } from 'rxjs';
import { TokenStorageService } from '../../../core/services/token-storage.service';
import { API_CONFIG } from '../../../core/config/api.config';
import { ShadowingNotification } from '../dto/shadowing.dto';

/**
 * STOMP client cho broker RIÊNG của shadowing-service (/ws-shadow qua gateway).
 * Connect khi vào trang practice, disconnect khi rời trang — tiết kiệm kết nối.
 */
@Injectable({ providedIn: 'root' })
export class ShadowingNotificationService {
  private readonly tokenStorage = inject(TokenStorageService);

  private readonly client = new Client({
    reconnectDelay: 5000,
    heartbeatIncoming: 4000,
    heartbeatOutgoing: 4000,
    beforeConnect: () => {
      const token = this.tokenStorage.getAccessToken();
      const wsUrl = this.getWsUrl();
      if (token) {
        this.client.brokerURL = `${wsUrl}?token=${encodeURIComponent(token)}`;
        this.client.connectHeaders = { Authorization: `Bearer ${token}` };
      } else {
        this.client.brokerURL = wsUrl;
        this.client.connectHeaders = {};
      }
    },
    onConnect: () => {
      this.client.subscribe('/user/queue/shadowing', (frame: IMessage) => {
        const payload = this.parseFrame(frame);
        if (payload) {
          this.notificationsSubject.next(payload);
        }
      });
    },
    onStompError: (frame) => {
      console.error('[shadowing-ws] STOMP error:', frame.headers['message']);
    },
  });

  private readonly notificationsSubject = new BehaviorSubject<ShadowingNotification | null>(null);

  readonly notifications$: Observable<ShadowingNotification> = this.notificationsSubject.pipe(
    filter((n): n is ShadowingNotification => n !== null),
  );

  private getWsUrl(): string {
    const base = API_CONFIG.baseUrl || 'http://localhost:8080';
    return base.replace(/^http/, 'ws') + '/ws-shadow';
  }

  connect(): void {
    const token = this.tokenStorage.getAccessToken();
    if (!token || this.tokenStorage.isAccessTokenExpired(token)) {
      console.warn('[shadowing-ws] Chưa có token hợp lệ — trì hoãn kết nối');
      return;
    }
    if (this.client.active) return;
    this.client.activate();
  }

  disconnect(): void {
    if (this.client.active) {
      this.client.deactivate();
    }
  }

  private parseFrame(frame: IMessage): ShadowingNotification | null {
    if (!frame?.body) return null;
    try {
      return JSON.parse(frame.body) as ShadowingNotification;
    } catch {
      return null;
    }
  }
}
