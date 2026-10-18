import { inject, Injectable } from '@angular/core';
import { Client, IMessage } from '@stomp/stompjs';
import { BehaviorSubject, filter, Observable } from 'rxjs';
import { TokenStorageService } from './token-storage.service';
import { API_CONFIG } from '../config/api.config';

export interface VideoNotificationResponse {
  lessonId: number;
  status: 'COMPLETED' | 'FAILED' | 'PROCESSING' | string;
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class VideoNotificationWebSocketService {
  private readonly tokenStorage = inject(TokenStorageService);

  private readonly client = new Client({
    reconnectDelay: 5000,
    heartbeatIncoming: 4000,
    heartbeatOutgoing: 4000,
    debug: (message: string) => {
      console.debug('[video-notification-ws]', message);
    },
    beforeConnect: () => {
      const token = this.tokenStorage.getAccessToken();
      const wsUrl = this.getWsUrl();
      if (token) {
        this.client.brokerURL = `${wsUrl}?token=${encodeURIComponent(token)}`;
        this.client.connectHeaders = {
          Authorization: `Bearer ${token}`,
        };
      } else {
        this.client.brokerURL = wsUrl;
        this.client.connectHeaders = {};
      }
    },
    onConnect: () => {
      console.info('[video-notification-ws] STOMP connected successfully');
      this.client.subscribe('/user/queue/video', (frame: IMessage) => {
        const payload = this.parseFrame(frame);
        if (payload) {
          this.notificationsSubject.next(payload);
        }
      });
    },
    onStompError: (frame) => {
      console.error('Video notification STOMP error:', frame.headers['message'], frame.body);
    },
    onWebSocketClose: (event) => {
      console.debug('[video-notification-ws] WebSocket closed', event);
    },
    onWebSocketError: (event) => {
      console.error('[video-notification-ws] WebSocket error', event);
    },
  });

  private readonly notificationsSubject = new BehaviorSubject<VideoNotificationResponse | null>(
    null,
  );

  readonly notifications$: Observable<VideoNotificationResponse> = this.notificationsSubject.pipe(
    filter((notification): notification is VideoNotificationResponse => notification !== null),
  );

  private getWsUrl(): string {
    const base = API_CONFIG.baseUrl || 'http://localhost:8080';
    return base.replace(/^http/, 'ws') + '/ws';
  }

  connect(): void {
    const token = this.tokenStorage.getAccessToken();
    if (!token || this.tokenStorage.isAccessTokenExpired(token)) {
      console.warn('[video-notification-ws] No valid access token, delaying connection');
      return;
    }

    const wsUrl = this.getWsUrl();
    this.client.brokerURL = `${wsUrl}?token=${encodeURIComponent(token)}`;
    this.client.connectHeaders = {
      Authorization: `Bearer ${token}`,
    };

    if (this.client.active) {
      return;
    }

    this.client.activate();
  }

  disconnect(): void {
    if (this.client.active) {
      this.client.deactivate();
    }
  }

  private parseFrame(frame: IMessage): VideoNotificationResponse | null {
    if (!frame?.body) {
      return null;
    }

    try {
      return JSON.parse(frame.body) as VideoNotificationResponse;
    } catch {
      return null;
    }
  }
}
