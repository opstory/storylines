import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ChangingService, ChangingStep, OtherAction } from '../../services/changing.service';
import { Observable } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-changing-panel',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, MatTooltipModule, TranslatePipe],
  templateUrl: './changing-panel.component.html',
  styleUrl: './changing-panel.component.scss',
})
export class ChangingPanelComponent implements OnInit {
  steps$: Observable<ChangingStep[]>;
  otherActions$: Observable<OtherAction[]>;

  constructor(private changingService: ChangingService) {
    this.steps$ = this.changingService.steps$;
    this.otherActions$ = this.changingService.otherActions$;
  }

  ngOnInit(): void {}

  toggleStep(stepId: string): void {
    this.changingService.toggleStep(stepId);
  }

  finishChanging(): void {
    this.changingService.finishChanging();
  }

  getCompletedCount(): number {
    return this.changingService.getCompletedStepsCount();
  }

  getTotalCount(): number {
    return this.changingService.getTotalStepsCount();
  }

  trackByStepId(index: number, step: ChangingStep): string {
    return step.id;
  }

  trackByActionId(index: number, action: OtherAction): string {
    return action.id;
  }
}
