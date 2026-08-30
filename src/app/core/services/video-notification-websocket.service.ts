import { Injectable } from '@angular/core';
import { Client, IMessage } from '@stomp/stompjs';
import { BehaviorSubject, filter, Observable } from 'rxjs';

export interface VideoNotificationResponse {
  lessonId: number;
  status: 'COMPLETED' | 'FAILED' | 'PROCESSING' | string;
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class VideoNotificationWebSocketService {
  private readonly client = new Client({
    brokerURL: 'ws://localhost:8081/ws',
    reconnectDelay: 5000,
    heartbeatIncoming: 4000,
    heartbeatOutgoing: 4000,
    debug: (message: string) => {
      console.debug('[video-notification-ws]', message);
    },
    onConnect: () => {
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
  });

  private readonly notificationsSubject = new BehaviorSubject<VideoNotificationResponse | null>(null);

  readonly notifications$: Observable<VideoNotificationResponse> = this.notificationsSubject.pipe(
    filter((notification): notification is VideoNotificationResponse => notification !== null),
  );

  connect(): void {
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
