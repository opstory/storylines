import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ApiService } from './api.service';
import { OrganizationStoreService } from './organization-store.service';
import { TranslateService } from '@ngx-translate/core';

export interface ChangingStep {
  id: string;
  title: string;
  completed: boolean;
}

export interface OtherAction {
  id: string;
  title: string;
}

@Injectable({
  providedIn: 'root',
})
export class ChangingService {
  private readonly changingSteps: ChangingStep[] = [
    { id: 'compensation', title: 'Status of compensation resources', completed: false },
    { id: 'situation', title: 'Situation summary', completed: false },
    { id: 'analysis', title: 'Systematic analysis overview', completed: false },
    {
      id: 'news',
      title: 'Zone updates since the previous handover shift',
      completed: false,
    },
    {
      id: 'exploitation',
      title: 'Recent changes to operating diagrams in the zone',
      completed: false,
    },
    { id: 'outages', title: 'Outage overview', completed: false },
    { id: 'tension', title: 'Live-line work overview', completed: false },
    {
      id: 'interventions',
      title: 'Overview of interventions on in-service assets',
      completed: false,
    },
    {
      id: 'switching',
      title: 'Recent and upcoming switching operations',
      completed: false,
    },
    {
      id: 'tour',
      title: 'Zone walkthrough based on the shift diagram',
      completed: false,
    },
  ];

  private readonly otherActions: OtherAction[] = [
    { id: 'other-interventions', title: 'Overview of interventions on in-service assets' },
    { id: 'other-outages', title: 'Outage overview' },
  ];

  private isPanelOpenSubject = new BehaviorSubject<boolean>(false);
  public isPanelOpen$: Observable<boolean> = this.isPanelOpenSubject.asObservable();

  private stepsSubject = new BehaviorSubject<ChangingStep[]>(this.changingSteps);
  public steps$: Observable<ChangingStep[]> = this.stepsSubject.asObservable();

  private otherActionsSubject = new BehaviorSubject<OtherAction[]>(this.otherActions);
  public otherActions$: Observable<OtherAction[]> = this.otherActionsSubject.asObservable();

  private workspaceId: string | null = null;

  private snackBar = inject(MatSnackBar);

  constructor(
    private apiService: ApiService,
    private organizationStore: OrganizationStoreService,
    private translate: TranslateService
  ) {}

  setWorkspaceId(workspaceId: string): void {
    this.workspaceId = workspaceId;
  }

  togglePanel(): void {
    this.isPanelOpenSubject.next(!this.isPanelOpenSubject.value);
  }

  openPanel(): void {
    this.isPanelOpenSubject.next(true);
  }

  closePanel(): void {
    this.isPanelOpenSubject.next(false);
  }

  isPanelOpen(): boolean {
    return this.isPanelOpenSubject.value;
  }

  toggleStep(stepId: string): void {
    const steps = this.stepsSubject.value;
    const step = steps.find(s => s.id === stepId);
    if (step) {
      step.completed = !step.completed;
      this.stepsSubject.next([...steps]);
    }
  }

  getCompletedStepsCount(): number {
    return this.stepsSubject.value.filter(step => step.completed).length;
  }

  getTotalStepsCount(): number {
    return this.stepsSubject.value.length;
  }

  resetSteps(): void {
    const steps = this.stepsSubject.value;
    steps.forEach(step => (step.completed = false));
    this.stepsSubject.next([...steps]);
  }

  async finishChanging(): Promise<void> {
    if (this.workspaceId) {
      // Get current steps
      const currentSteps = this.stepsSubject.value;

      // Create passing step data with step_id and title
      const passingSteps = currentSteps.map(step => ({
        step_id: step.id,
        title: step.title,
        completed: step.completed,
      }));

      try {
        // Save completed passing to API
        const saveObservable = await this.apiService.saveCompletedPassing(this.workspaceId, {
          steps: passingSteps,
        });

        saveObservable.subscribe({
          next: response => {
            this.snackBar.open(
              this.translate.instant('changingPanel.saved'),
              this.translate.instant('common.close'),
              {
                duration: 3000,
              }
            );
            this.resetSteps();
            this.closePanel();
          },
          error: error => {
            console.error('Error saving completed passing:', error);
            this.snackBar.open(
              this.translate.instant('changingPanel.saveError'),
              this.translate.instant('common.close'),
              {
                duration: 5000,
              }
            );
          },
        });
      } catch (error) {
        console.error('Error saving completed passing:', error);
      }
    }
  }
}
