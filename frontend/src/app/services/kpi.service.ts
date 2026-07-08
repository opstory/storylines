import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { KpiConfig, DEFAULT_KPI_CONFIGS } from '../models/kpi-config';

const KPI_CONFIG_STORAGE_KEY = 'storylines-kpi-config';

@Injectable({
  providedIn: 'root',
})
export class KpiService {
  private kpiConfigsSubject = new BehaviorSubject<KpiConfig[]>([]);
  public kpiConfigs$ = this.kpiConfigsSubject.asObservable();

  constructor() {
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

  // Reset to default configurations
  public resetToDefaults(): void {
    this.updateConfigs([...DEFAULT_KPI_CONFIGS]);
  }

  // Load configurations from localStorage
  private loadConfigs(): void {
    try {
      const saved = localStorage.getItem(KPI_CONFIG_STORAGE_KEY);
      if (saved) {
        const configs = JSON.parse(saved) as KpiConfig[];
        this.kpiConfigsSubject.next(configs);
      } else {
        // Use defaults
        this.kpiConfigsSubject.next([...DEFAULT_KPI_CONFIGS]);
      }
    } catch (error) {
      console.warn('Failed to load KPI configs from localStorage:', error);
      this.kpiConfigsSubject.next([...DEFAULT_KPI_CONFIGS]);
    }
  }

  // Save configurations to localStorage
  private saveConfigs(configs: KpiConfig[]): void {
    try {
      localStorage.setItem(KPI_CONFIG_STORAGE_KEY, JSON.stringify(configs));
    } catch (error) {
      console.error('Failed to save KPI configs to localStorage:', error);
    }
  }
}
