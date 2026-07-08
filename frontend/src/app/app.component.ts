import { Component, OnInit } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatListModule } from '@angular/material/list';
import { MatButtonModule } from '@angular/material/button';
import { RouterOutlet } from '@angular/router';
import { NotificationContainerComponent } from './components/notification-container/notification-container.component';
import { WebsocketService } from './services/websocket.service';
import { MatDialog } from '@angular/material/dialog';
import { FeaturesService } from './services/features.service';
import { FeaturesDialogComponent } from './components/features-dialog/features-dialog.component';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    MatIconModule,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatButtonModule,
    NotificationContainerComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  constructor(
    private websocketService: WebsocketService,
    private dialog: MatDialog,
    private featuresService: FeaturesService
  ) {}

  ngOnInit(): void {
    // Listen for organization update from admin and reload page
    this.websocketService.onMessage('userOrganizationUpdated').subscribe(() => {
      console.log('User organization updated, reloading page...');
      window.location.reload();
    });

    // Check for unseen features on boot
    this.featuresService.getReleaseNotes().subscribe(() => {
      if (this.featuresService.hasUnseenVersions()) {
        this.dialog.open(FeaturesDialogComponent, {
          width: '600px',
          maxHeight: '90vh',
        });
      }
    });
  }
}
