export interface ReleaseItem {
  title: string;
  description?: string;
}

export interface ReleaseNoteData {
  date: string;
  features?: ReleaseItem[];
  bugFixes?: ReleaseItem[];
  improvements?: ReleaseItem[];
}

export interface ReleaseNote {
  version: string;
  date: string;
  features?: ReleaseItem[];
  bugFixes?: ReleaseItem[];
  improvements?: ReleaseItem[];
}
