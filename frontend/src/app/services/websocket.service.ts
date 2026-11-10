import { environment } from '../../environments/environment';
import { Injectable, OnDestroy } from '@angular/core';
import { AuthService } from './auth.service';
import { Subject, BehaviorSubject, Observable } from 'rxjs';
import { filter, takeUntil } from 'rxjs/operators';

type MessageType =
  | 'cardAdded'
  | 'cardDeleted'
  | 'cardUpdated'
  | 'cardsUpdated'
  | 'openCard'
  | 'reminderAdded'
  | 'reminderUpdated'
  | 'reminderDeleted'
  | 'passingCreated'
  | 'userOrganizationUpdated'
  | 'storylineUpdated'
  | 'storylineDeleted'
  | 'commentAdded'
  | 'collectionAdded'
  | 'collectionUpdated'
  | 'collectionDeleted';

interface WebSocketMessage {
  type: MessageType;
  data: any;
}

@Injectable({
  providedIn: 'root',
})
export class WebsocketService implements OnDestroy {
  private ws: WebSocket | null = null;
  private readonly messageSubject = new Subject<WebSocketMessage>();
  private readonly connectionStatusSubject = new BehaviorSubject<boolean>(false);
  private readonly destroy$ = new Subject<void>();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 50;
  private reconnectDelay = 3000;

  public message$ = this.messageSubject.asObservable();
  public isConnected$ = this.connectionStatusSubject.asObservable();

  constructor(private authService: AuthService) {
    // Subscribe to authentication changes and connect when ready
    this.authService
      .getAuthReadyObservable()
      .pipe(
        filter((isReady: boolean) => isReady),
        takeUntil(this.destroy$)
      )
      .subscribe(() => {
        this.connectIfNeeded();
      });
  }

  private connectIfNeeded(): void {
    if (this.ws !== null) {
      return; // Already connected or connecting
    }

    const token = this.authService.getToken();
    if (environment.authEnabled && !token) {
      console.error('WebSocket: No token available');
      return;
    }

    const wsUrl = environment.authEnabled
      ? `${environment.websocketUrl}?token=${encodeURIComponent(token || '')}`
      : environment.websocketUrl;
    console.log('WebSocket: Connecting...');

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        console.log('WebSocket connection opened');
        this.reconnectAttempts = 0;
        this.connectionStatusSubject.next(true);
      };

      this.ws.onclose = () => {
        console.log('WebSocket connection closed');
        this.ws = null;
        this.connectionStatusSubject.next(false);
        this.handleDisconnect();
      };

      this.ws.onerror = error => {
        console.error('WebSocket error:', error);
        this.connectionStatusSubject.next(false);
        this.handleDisconnect();
      };

      this.ws.onmessage = event => {
        const message: WebSocketMessage = JSON.parse(event.data);
        this.messageSubject.next(message);
      };
    } catch (error) {
      console.error('WebSocket connection error:', error);
      this.ws = null;
      this.connectionStatusSubject.next(false);
      this.handleDisconnect();
    }
  }

  private handleDisconnect(): void {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      console.log(
        `WebSocket: Reconnecting... (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`
      );
      setTimeout(() => this.connectIfNeeded(), this.reconnectDelay);
    } else {
      console.error('WebSocket: Max reconnection attempts reached');
    }
  }

  /**
   * Subscribe to a specific message type
   * @param type The message type to listen for
   * @returns Observable that emits when messages of this type arrive
   */
  onMessage(type: MessageType): Observable<any> {
    return this.message$.pipe(
      filter(msg => msg.type === type),
      takeUntil(this.destroy$),
      // Map to just the data, not the entire message
      this.extractMessageData()
    );
  }

  private extractMessageData() {
    return (source: Observable<WebSocketMessage>) =>
      new Observable(subscriber => {
        source.subscribe({
          next: (msg: WebSocketMessage) => subscriber.next(msg.data),
          error: (err: any) => subscriber.error(err),
          complete: () => subscriber.complete(),
        });
      });
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.destroy$.next();
    this.destroy$.complete();
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}
