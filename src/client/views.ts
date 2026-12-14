// Saved views of the Data browser, as the API's /apps/{id}/views gives them.
// A view only reads: nothing in it writes the app's data.

export type ViewVisibility = "personal" | "team";

export interface ViewFilter {
  field: string;
  constraint: string;
  compareTo?: unknown;
}

export interface ViewColorRule {
  /** For a key constraint: the key inside an Object field */
  key?: string;
  field: string;
  constraint: string;
  value?: unknown;
  color: string;
}

/** How a view shows its rows: a table (null), a kanban or a calendar */
export interface ViewLayout {
  type: "table" | "kanban" | "calendar";
  groupBy?: string;
  dateField?: string;
  cardFields?: string[];
  showEmpty?: boolean;
}

export interface SavedView {
  id: string;
  className: string;
  name: string;
  visibility: ViewVisibility;
  mine: boolean;
  canChange: boolean;
  isDefault: boolean;
  position: number;
  filters: ViewFilter[];
  sort?: string;
  hidden: string[];
  colors: ViewColorRule[];
  layout?: ViewLayout | null;
  by: { name?: string; tokenName?: string; client?: string };
}

export interface ViewsList {
  views: SavedView[];
  limits: { perClass: number; perApp: number };
}

/** A new view, or a change to one (only what is given changes) */
export interface ViewInput {
  className?: string;
  name?: string;
  visibility?: ViewVisibility;
  filters?: ViewFilter[];
  sort?: string | null;
  hidden?: string[];
  colors?: ViewColorRule[];
  layout?: ViewLayout | null;
  isDefault?: boolean;
  position?: number;
}

/** How a field of a class is shown in the Data browser, on top of its Parse type */
export type FieldShowAs =
  | "select" | "email" | "url" | "phone" | "longText"
  | "multiSelect" | "attachments"
  | "currency" | "percent" | "rating";

export interface FieldOption {
  value: string;
  color?: string;
}

export interface FieldSetting {
  className: string;
  field: string;
  showAs: FieldShowAs;
  options?: FieldOption[];
  currency?: string;
  scale?: number;
  max?: number;
  /** The app's own server refuses a value that does not fit, whoever writes it */
  enforce?: boolean;
  by?: { name?: string; tokenName?: string; client?: string };
}

/** showAs "default" shows the field as its plain type again */
export interface FieldSettingInput {
  showAs: FieldShowAs | "default";
  options?: FieldOption[];
  currency?: string;
  scale?: number;
  max?: number;
  /** The app's own server refuses a value that does not fit */
  enforce?: boolean;
  /** Why the server should check it, for the person who agrees */
  why?: string;
}

export interface FieldSettingSaved {
  setting: FieldSetting | null;
  /** Nothing changed: the request that waits for the person */
  asked?: { requestId: string; next: string };
  /** How the copy of the rules in the app's database stands */
  server?: { rules: number; version: number; applied: boolean; error?: string };
}
