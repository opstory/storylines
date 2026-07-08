import { Component, Input, Output, EventEmitter, OnInit } from '@angular/core';
import { SharedMaterialModule } from '../../shared/shared-material.module';

@Component({
  selector: 'app-error-message',
  imports: [SharedMaterialModule],
  templateUrl: './error-message.component.html',
  styleUrl: './error-message.component.scss',
})
export class ErrorMessageComponent implements OnInit {
  @Input() errorMessage: string | null = null;
  @Output() refreshClick = new EventEmitter<void>();

  hasRefreshListener: boolean = false;

  ngOnInit() {
    // Check if refreshClick event is subscribed to by counting subscriptions
    this.hasRefreshListener = (this.refreshClick as any).observers?.length > 0 || false;
  }

  onRefresh() {
    this.refreshClick.emit();
  }
}
