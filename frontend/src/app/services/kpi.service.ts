import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { KpiConfig, DEFAULT_KPI_CONFIGS } from '../models/kpi-config';

const KPI_CONFIG_STORAGE_PREFIX = 'storylines-kpi-config-';

@Injectable({
  providedIn: 'root',
})
export class KpiService {
  private kpiConfigsSubject = new BehaviorSubject<KpiConfig[]>([]);
  public kpiConfigs$ = this.kpiConfigsSubject.asObservable();

  private workspaceId: string | null = null;

  // Set the active workspace and (re)load its KPI configuration
  public setWorkspaceId(workspaceId: string | null): void {
    if (this.workspaceId === workspaceId) return;
    this.workspaceId = workspaceId;
    this.loadConfigs();
  }

  // Get current KPI configurations
  public getConfigs(): KpiConfig[] {
    return this.kpiConfigsSubject.value;
  }

  // Update KPI configurations
  public updateConfigs(configs: KpiConfig[]): void {
    this.kpiConfigsSubject.next(configs);
    this.saveConfigs(configs);
  }

  // Add a tag KPI
  public addTagKpi(tagName: string): void {
    const configs = this.getConfigs();
    const newConfig: KpiConfig = {
      id: `tag-${tagName}-${Date.now()}`,
      type: 'tag',
      label: tagName,
      icon: 'label',
      enabled: true,
      tagName,
    };
    this.updateConfigs([...configs, newConfig]);
  }

  // Reset to default configurations (no KPIs enabled)
  public resetToDefaults(): void {
    this.updateConfigs([...DEFAULT_KPI_CONFIGS]);
  }

  private getStorageKey(): string | null {
    return this.workspaceId ? `${KPI_CONFIG_STORAGE_PREFIX}${this.workspaceId}` : null;
  }

  // Load configurations from localStorage for the current workspace
  private loadConfigs(): void {
    const storageKey = this.getStorageKey();
    if (!storageKey) {
      // No workspace open - nothing to show
      this.kpiConfigsSubject.next([]);
      return;
    }

    try {
      const saved = localStorage.getItem(storageKey);
      const configs = saved ? (JSON.parse(saved) as KpiConfig[]) : [...DEFAULT_KPI_CONFIGS];
      this.kpiConfigsSubject.next(configs);
    } catch (error) {
      console.warn('Failed to load KPI configs from localStorage:', error);
      this.kpiConfigsSubject.next([...DEFAULT_KPI_CONFIGS]);
    }
  }

  // Save configurations to localStorage for the current workspace
  private saveConfigs(configs: KpiConfig[]): void {
    const storageKey = this.getStorageKey();
    if (!storageKey) return;

    try {
      localStorage.setItem(storageKey, JSON.stringify(configs));
    } catch (error) {
      console.error('Failed to save KPI configs to localStorage:', error);
    }
  }
}
