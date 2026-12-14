// The indexes of a class of the app's database, as the API's
// /apps/{id}/indexes/{className} gives them.

export interface IndexFieldInput {
  field: string;
  order?: "asc" | "desc";
}

export interface IndexFieldInfo {
  field: string;
  /** asc, desc, or the kind of a special index (text, 2dsphere) */
  order: string;
}

export interface IndexInfo {
  name: string;
  fields: IndexFieldInfo[];
  /** Made through SashiDo: it can be removed there */
  madeHere: boolean;
  unique?: boolean;
  size?: number;
}

export interface IndexBuildInfo {
  id?: string;
  name: string;
  fields: IndexFieldInfo[];
  since: string;
  /** scheduled, building, held, failed, denied */
  state?: string;
  ahead?: number;
  failed?: string;
}

export interface ClassIndexes {
  className: string;
  rows: number;
  dataSize: number;
  indexes: IndexInfo[];
  building: IndexBuildInfo[];
  busy: boolean;
  left: number;
}

export interface IndexCheck {
  className: string;
  name: string;
  fields: IndexFieldInfo[];
  /** make, already, covered, refused */
  would: string;
  sameAs?: string;
  rows: number;
  indexes: number;
  buildSeconds: number;
  sizeFrom: number;
  sizeTo: number;
  busy: boolean;
  sampled: number;
  sample: Array<{ field: string; values: number; empty: number }>;
  notes: string[];
}

export interface IndexCreated {
  className: string;
  name: string;
  fields: IndexFieldInfo[];
  /** ready, already, building, scheduled, held, or asked (it waits for the person) */
  state: string;
  requestId?: string;
  next?: string;
}
