import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { UserInfo } from '../../../models/user';

export interface SidebarLink {
  id: string;
  label: string;
  icon: string;
}

export interface SidebarSection {
  title: string;
  icon: string;
  isAdmin?: boolean;
  links: SidebarLink[];
}

@Component({
  selector: 'app-sidebar-navigation',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, MatTooltipModule],
  templateUrl: './sidebar-navigation.component.html',
  styleUrl: './sidebar-navigation.component.scss',
})
export class SidebarNavigationComponent {
  @Input() sections: SidebarSection[] = [];
  @Input() selectedSectionId: string | null = null;
  @Input() userInfo: UserInfo | null = null;
  @Output() sectionChanged = new EventEmitter<string>();

  // Track collapsed state for each category
  collapsedCategories: Map<string, boolean> = new Map();

  isAdminSection(section: SidebarSection): boolean {
    return section.isAdmin || false;
  }

  shouldShowSection(section: SidebarSection): boolean {
    // Check if admin first
    if (this.isAdminSection(section)) return this.userInfo?.is_admin || false;

    // Non-admin sections always show
    return true;
  }

  selectSection(sectionId: string): void {
    this.sectionChanged.emit(sectionId);
  }

  toggleCategory(sectionTitle: string): void {
    const isCurrentlyCollapsed = this.collapsedCategories.get(sectionTitle) || false;
    this.collapsedCategories.set(sectionTitle, !isCurrentlyCollapsed);
  }

  isCategoryCollapsed(sectionTitle: string): boolean {
    return this.collapsedCategories.get(sectionTitle) || false;
  }
}
