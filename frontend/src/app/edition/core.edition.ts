import { Edition } from './edition.model';

export const DOCS_URL = 'https://docs.storylines.irt-systemx.fr/';

export const EDITION: Edition = {
  id: 'core',
  label: '',
  routes: [],
  workspaceActions: [
    {
      id: 'shift-schedule',
      icon: 'chart-bar',
      labelKey: 'workspaces.shiftSchedule',
      unavailableUrl: DOCS_URL,
    },
  ],
  extraTranslations: [],
};
