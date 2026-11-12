export interface ReleaseItem {
  title: string;
  description?: string;
}

export interface ReleaseNoteData {
  date: string;
  /** Edition release notes only: the core version the release is built on */
  coreVersion?: string;
  features?: ReleaseItem[];
  bugFixes?: ReleaseItem[];
  improvements?: ReleaseItem[];
}

export interface ReleaseNote extends ReleaseNoteData {
  version: string;
  /** Unique across the core and edition notes, used to remember which releases were seen */
  key: string;
  /** Product name shown before the version when the dialog lists several products' notes */
  product?: string;
}
