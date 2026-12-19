import type { ServerReport } from "./serverReport.js";
import axios, { AxiosInstance, AxiosError } from 'axios';
import { appConfig } from '../config.js';
import { auditHeaders } from '../audit.js';
import { AppSettingsView, CustomDomain, SettingsPatch, SettingsUpdate } from './settings.js';
import { FieldSetting, FieldSettingInput, FieldSettingSaved, SavedView, ViewInput, ViewsList } from './views.js';
import { ClassIndexes, IndexCheck, IndexCreated, IndexFieldInput } from './indexes.js';
import { ProcessMetrics, ProcessMetricsRange } from './metrics.js';
import { CodeDraft, CodeOperation, DraftChange, DraftFile, RepositoryFile, DraftSettings } from './code.js';
import { PushDraft, PushDraftBody } from './pushDrafts.js';

export interface Replicas {
  auto: boolean;
  min: number;
  max: number;
}

export interface Deployment {
  objectId: string;
  name: string;
  number: number;
  /** Active: serves traffic; Running: rolling out; Complete, Cancelled, Failed */
  phase: string;
  region?: string;
  replicas?: Replicas;
  duration?: number;
  createdAt: string;
  updatedAt?: string;
}

/** What started a deployment, as the API's history says it */
export interface DeploymentCause {
  /** settings, env, domain, push_certificate, engine, manual, build */
  kind: string;
  /** names only; before/after only for settings that hold nothing secret */
  changes?: Array<{ name: string; change: string; from?: string; to?: string }>;
  build?: { number?: number; source?: string; commit?: string; message?: string; reason?: string };
}

/** Who started it and through what */
export interface DeploymentStartedBy {
  client: string;
  user?: { name?: string; email?: string };
  tokenName?: string;
  mcpClient?: string;
  mcpTool?: string;
  /** only for the caller's own changes */
  ip?: string;
}

/** A deployment of the history: only what the customer's team started */
export interface DeploymentHistoryEntry extends Deployment {
  cause?: DeploymentCause;
  startedBy?: DeploymentStartedBy;
}

export interface AppSettingsForToken {
  /** per region: {name, billingPolicy} */
  engine?: Record<string, { name: string; billingPolicy: string }>;
  highly_available?: boolean;
  engine_scaling_config?: { min?: number; max?: number; buffer?: number };
}

export interface App {
  objectId: string;
  name: string;
  appId: string;
  region: string;
  serviceName?: string;
  /** e.g. release-6.5.11-preview */
  parseServerVersion?: string;
  settings?: AppSettingsForToken;
  deployment?: Deployment;
  createdAt: string;
  updatedAt: string;
  /** The app's part of its Dashboard address (from its name) */
  slug?: string;
  /**
   * The app in the Dashboard. Its pages are under it, e.g.
   * `${dashboardUrl}/browser/Order`: they are listed in the Dashboard guides
   * for agents, so only this stable part is given here.
   */
  dashboardUrl?: string;
}

/** A request sent to SashiDo support */
export interface SupportRequestSent {
  ticketId: string;
  answerTo: string;
}

/** An Activity record (the API's audit log) */
export interface Activity {
  objectId: string;
  type: string;
  createdAt: string;
  ip?: string;
  app?: { objectId: string };
  data?: { message?: string; params?: Record<string, unknown> };
  actor?: { kind: string; tokenId?: string; tokenName?: string };
  via?: { client?: string; mcpClient?: string; mcpTool?: string; requestId?: string };
  result?: { status: string; code?: number; message?: string };
  source?: string;
}

export interface ParseServerVersion {
  imageTag: string;
  version: string;
  /** what new apps get by default */
  latest?: boolean;
}

export interface AppDetails extends App {
  masterKey?: string;
  clientKey?: string;
  javascriptKey?: string;
  restApiKey?: string;
  webhookKey?: string;
  serverUrl?: string;
  parseVersion?: string;
}

export interface Build {
  objectId: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  number?: number;
  trigger?: {
    type: string;
    githubData?: Record<string, unknown>;
  };
}

export interface EnvVariable {
  name: string;
  value: string;
}

export interface ScaleConfig {
  min?: number;
  max?: number;
  current?: number;
  auto: boolean;
  cpuTarget?: number;
}

export interface ApiError {
  code: number;
  message: string;
}

export interface ParseServerEngine {
  name: string;
  billingPolicy: 'monthly' | 'hourly';
  price: number;
  /** the API keeps cpu and ram (MB) under params */
  params?: { cpu?: number; ram?: number };
  cpu?: number;
  ram?: number;
  allowedInTrial?: boolean;
  supportsAutoScaling?: boolean;
  supportsHighAvailability?: boolean;
  default?: boolean;
}

export class SashidoApiError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code?: number
  ) {
    super(message);
    this.name = 'SashidoApiError';
  }
}

/** What GET /tokens/current says about the access token */
export interface TokenInfo {
  id: string;
  name: string;
  scopes: string[];
  appIds: string[] | null;
  expiresAt: string | null;
  user: { objectId: string; username: string };
  /** The server the token was issued for, when a person signed in from an application */
  resource?: string;
}

export interface BuildLog {
  buildId: string;
  number?: number;
  phase?: string;
  finished: boolean;
  text: string;
  truncated: boolean;
}

/**
 * The SashiDo API with a personal access token. The token's scopes decide
 * what each call may do; app keys are never returned to it.
 */
/** One note of an app's memory */
export interface AppMemoryNote {
  id: string;
  kind: 'rule' | 'decision' | 'fact';
  text: string;
  why?: string;
  by: { name?: string; tokenName?: string; client?: string };
  agreed?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppMemory {
  notes: AppMemoryNote[];
  rulesNeedMe: boolean;
  limits: { maxNotes: number; maxTextLength: number };
}

/** Who made or changed a dashboard */
export interface DashboardAuthor {
  name?: string;
  tokenName?: string;
  client?: string;
}

/** A dashboard in the list of an app's dashboards */
export interface DashboardSummary {
  id: string;
  title: string;
  widgets: number;
  /** The version it shows; 0 while nothing was kept: it is only a draft */
  version: number;
  /** A change waits for a person to keep it or discard it */
  hasDraft: boolean;
  by: DashboardAuthor;
  changedBy: DashboardAuthor;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardList {
  dashboards: DashboardSummary[];
  limits: { maxDashboards: number; maxWidgets: number };
}

/** One widget of a description, as the API keeps it (every default written out) */
export interface DashboardWidget {
  id: string;
  type: string;
  title: string;
  source: string;
  [key: string]: unknown;
}

export interface DashboardDefinition {
  title: string;
  refresh: number;
  timezone: string;
  widgets: DashboardWidget[];
}

/** A dashboard with its description */
export interface Dashboard extends Omit<DashboardSummary, 'widgets'> {
  /** What was kept last, which is what screens show; null while it is only a draft */
  definition: DashboardDefinition | null;
  /** A change that waits for a person: beside what it shows, not in its place */
  draft?: { definition: DashboardDefinition; by: DashboardAuthor; at: string };
}

/** What one widget shows right now, or why it shows nothing */
export interface DashboardWidgetValues {
  /** combo: the points of each of its series; groups: the values by label of each */
  series?: Array<{ id: string; unit?: string; points?: Array<{ t: number; v: number }>; rows?: Array<{ label: string; value: number }>; error?: string }>;
  /** status: the things and the state each is in */
  items?: Array<{ label: string; status: string; tone: string; at?: number }>;
  id: string;
  unit?: string;
  value?: number;
  previous?: number;
  points?: Array<{ t: number; v: number }>;
  /** each point stands for several readings; chosen false: more than fit, and nobody said how */
  together?: { seconds: number; take: string; chosen?: boolean };
  rows?: Array<{ label: string; value: number }>;
  limit?: number;
  error?: string;
}

export interface DashboardValues {
  id: string;
  title: string;
  refresh: number;
  at: string;
  widgets: DashboardWidgetValues[];
}

/** What is sent to make or change a dashboard: checked by the API */
export interface DashboardMark {
  at: string;
  label: string;
}

export interface DashboardBody {
  /** Moments marked on every chart over time */
  marks?: DashboardMark[];
  /** Also mark the deploys of the app */
  deploys?: boolean;
  title: string;
  refresh?: number;
  timezone?: string;
  widgets: Array<Record<string, unknown>>;
}

/** One daily metric of an app over a period */
export interface AppMetric {
  name: string;
  what: string;
  unit: "count" | "bytes";
  /** total: summed over the period; level: as of the last day */
  kind: "total" | "level";
  latest: number;
  first: number;
  total: number;
  peak: number;
  peakOn: string | null;
}

export interface AppMetricsSummary {
  days: number;
  from: string | null;
  to: string | null;
  metrics: AppMetric[];
}

export interface SupportRequestSent {
  ticketId: string;
  answerTo: string;
}

export interface AppMemoryChange {
  note?: AppMemoryNote;
  waiting?: { requestId: string; next: string };
}

/** An app the token may ask the person for, or already reaches */
export interface AskableApp {
  objectId: string;
  name: string;
  allowed: boolean;
}

/** Something asked of the person, and how it stands */
/**
 * The answer to a publish in an app whose owner saves code themselves:
 * nothing was published, a request waits for them in the Dashboard
 */
export interface PublishWaits {
  waiting: { requestId: string; next: string; version: number };
}

export interface AssistantRequest {
  id: string;
  kind: 'app_access' | 'secret' | 'rule' | 'publish' | 'push' | 'index' | 'field_rule' | 'settings';
  state: 'waiting' | 'approved' | 'denied' | 'expired';
  app: { objectId: string; name: string };
  name?: string;
  why?: string;
  /**
   * publish: the draft's version, the paths it writes and removes, and the
   * operation that follows the commit once the person saved it
   */
  change?: {
    version?: number;
    files?: string[];
    deletes?: string[];
    operationId?: string;
    /** index, field_rule */
    className?: string;
    field?: string;
    name?: string;
    /** settings: each setting before and after */
    changes?: Array<{ setting: string; from: unknown; to: unknown }>;
  };
  expiresAt: string;
  /** What to say or do now, in the API's words */
  next: string;
}

export class SashidoClient {
  private client: AxiosInstance;

  constructor(token: string, apiUrl: string = appConfig.sashido.apiUrl) {
    this.client = axios.create({
      baseURL: apiUrl,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    // the tool call this request belongs to, for the API's audit log
    this.client.interceptors.request.use((config) => {
      for (const [name, value] of Object.entries(auditHeaders())) {
        config.headers.set(name, value);
      }
      return config;
    });

    this.client.interceptors.response.use(
      (response) => response,
      (error: AxiosError<ApiError>) => {
        if (error.response) {
          const { status, data } = error.response;
          // the API answers {code, message}, a plain text message (errors
          // thrown in controllers) or, for invalid input, the fields
          const body = data as unknown;
          let message = error.message;
          if (typeof body === 'string' && body.trim()) {
            message = body.trim();
          } else if (data && typeof data.message === 'string') {
            message = data.message;
          } else if (body && typeof body === 'object') {
            message = `Invalid input: ${JSON.stringify(body)}`;
          }
          throw new SashidoApiError(message, status, data?.code);
        }
        throw new SashidoApiError(error.message, 500);
      }
    );
  }

  // SECURITY: Fields that are SAFE to expose (case-insensitive)
  private static readonly ALLOWED_FIELDS = new Set([
    'restapikey', 'restApiKey',
    'serverurl', 'serverUrl',
    'appid', 'appId',
    'clientkey', 'clientKey',
    'dotnetkey', 'dotNetKey',
    'filekey', 'fileKey',
    'javascriptkey', 'javascriptKey',
    's3_base_url', 's3BaseUrl',
  ].map(f => f.toLowerCase()));

  // SECURITY: List of sensitive field names to ALWAYS remove (case-insensitive)
  private static readonly SENSITIVE_FIELDS = new Set([
    'masterkey', 'webhookkey', 'serverkey',
    'databaseuri', 'mongodburl', 'database_uri', 'connectionstring',
    'database', 'mongodb',
    'bcdn_zone_id', 'bcdn_last_tracked_transfer',
    'gcm', 'gcmsenderid', 'gcmapikey',
    'firebase', 'firebaseconfig',
    'oauthgoogleclientid', 'oauthgoogleclientsecret', 'oauth',
    'privatekey', 'serviceaccount',
    'env', 'customdeploymentenv',
    'password', 'secret', 'credential',
    'accesskey', 'secretkey', 'authkey', 'encryptionkey',
    'limits', // deployment.limits
  ]);

  // SECURITY: Patterns that indicate sensitive data in field names
  private static readonly SENSITIVE_PATTERNS = [
    /^master/i, /secret/i, /password/i, /credential/i,
    /mongodb/i, /database/i, /connection/i,
    /firebase/i, /gcm/i, /oauth/i, /private/i, /encrypt/i,
    /^bcdn_/i,
  ];

  // SECURITY: Check if a field name indicates sensitive data
  private isSensitiveField(fieldName: string): boolean {
    const lowerName = fieldName.toLowerCase();

    // First check if it's explicitly allowed
    if (SashidoClient.ALLOWED_FIELDS.has(lowerName)) {
      return false;
    }

    // Check exact matches
    if (SashidoClient.SENSITIVE_FIELDS.has(lowerName)) {
      return true;
    }

    // Check patterns
    return SashidoClient.SENSITIVE_PATTERNS.some(pattern => pattern.test(fieldName));
  }

  // SECURITY: Deep sanitize any object, removing sensitive fields recursively
  private deepSanitize(obj: unknown): unknown {
    if (obj === null || obj === undefined) {
      return obj;
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.deepSanitize(item));
    }

    if (typeof obj === 'object') {
      const sanitized: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(obj)) {
        // Skip sensitive fields entirely
        if (this.isSensitiveField(key)) {
          continue;
        }
        // Recursively sanitize nested objects
        sanitized[key] = this.deepSanitize(value);
      }
      return sanitized;
    }

    // For strings, check if it looks like a connection string
    if (typeof obj === 'string') {
      const str = obj as string;
      // Redact MongoDB connection strings
      if (str.startsWith('mongodb://') || str.startsWith('mongodb+srv://')) {
        return '[REDACTED_CONNECTION_STRING]';
      }
    }

    return obj;
  }

  // Apps - uses /users/info endpoint which returns apps under products.apps
  // SECURITY: Filters out sensitive credentials before returning
  async listApps(): Promise<App[]> {
    return (await this.accountAndApps()).apps;
  }

  /** The apps, and whose account this connection works in (its sign-in email) */
  async accountAndApps(): Promise<{ account: string | null; apps: App[] }> {
    const response = await this.client.get<{
      data: {
        user: Record<string, unknown>;
        products: {
          apps: App[];
        };
      };
    }>('/users/info');

    // Deep sanitize each app to remove ALL sensitive data
    const { user, products } = response.data.data;
    const account = [user?.['username'], user?.['email']].find((v): v is string => typeof v === 'string' && v !== '') ?? null;
    const apps = products.apps.map((app) => {
      const clean = this.deepSanitize(app) as App;
      // the Dashboard finds an app by "<objectId>-<slug>"
      if (clean.objectId && clean.slug) {
        clean.dashboardUrl = `${appConfig.sashido.dashboardUrl}/products/apps/${clean.objectId}-${clean.slug}`;
      }
      return clean;
    });
    return { account, apps };
  }

  // A request to SashiDo support: POST /apps/{id}/support about an app, POST /support about none
  async contactSupport(appObjectId: string | undefined, body: { kind: string; subject: string; message: string; debug?: Record<string, unknown> }): Promise<SupportRequestSent> {
    const path = appObjectId ? `/apps/${encodeURIComponent(appObjectId)}/support` : '/support';
    const response = await this.client.post<{ data: SupportRequestSent }>(path, body);
    return response.data.data;
  }

  // Create App - POST /apps
  async createApp(data: {
    name: string;
    region?: string;
    parseServerVersion?: string;
  }): Promise<App> {
    const response = await this.client.post<App>('/apps', data);
    return response.data;
  }

  /** The account's activity (audit log), newest first */
  async listActivities(options: { type?: string; page?: number; pageSize?: number } = {}): Promise<Activity[]> {
    const path = options.type ? `/activities/${encodeURIComponent(options.type)}` : '/activities';
    const response = await this.client.get<{ data: Activity[] }>(path, {
      params: { page: options.page || 1, pageSize: options.pageSize || 50 },
    });
    // of the app only its id and name, whatever the API includes
    return response.data.data.map((a) => ({
      ...a,
      app: a.app ? { objectId: a.app.objectId, name: (a.app as { name?: string }).name } : undefined,
    }));
  }

  /** The app's deployments, newest first */
  async listDeployments(appObjectId: string, limit = 10): Promise<Deployment[]> {
    const response = await this.client.get<{ data: Deployment[] }>(
      `/apps/${encodeURIComponent(appObjectId)}/deployments`,
      { params: { limit } },
    );
    return response.data.data;
  }

  /**
   * The deployment history with what started each and who, without what
   * the platform started; null when the API doesn't have it yet.
   */
  async getDeploymentHistory(appObjectId: string, limit = 10): Promise<DeploymentHistoryEntry[] | null> {
    try {
      const response = await this.client.get<{ data: DeploymentHistoryEntry[] }>(
        `/apps/${encodeURIComponent(appObjectId)}/deployments/history`,
        { params: { limit } },
      );
      return Array.isArray(response.data && response.data.data) ? response.data.data : null;
    } catch (e) {
      if (e instanceof SashidoApiError && e.statusCode === 404) {
        return null;
      }
      throw e;
    }
  }

  /** Why the app's server is down, read without it; null when the API doesn't have it yet */
  async getServerReport(appObjectId: string): Promise<ServerReport | null> {
    try {
      const response = await this.client.get<{ data: ServerReport }>(
        `/apps/${encodeURIComponent(appObjectId)}/server-report`,
      );
      return (response.data && response.data.data) || null;
    } catch (e) {
      // no such route answers 404 without a code; "App not found" has one
      if (e instanceof SashidoApiError && e.statusCode === 404 && e.code === undefined) {
        return null;
      }
      throw e;
    }
  }

  /**
   * CPU, memory, event loop lag and restarts of the app's processes with
   * what stands out; null when the API doesn't have it yet.
   */
  async getProcessMetrics(appObjectId: string, range: ProcessMetricsRange): Promise<ProcessMetrics | null> {
    try {
      const response = await this.client.get<{ data: ProcessMetrics }>(
        `/metrics/processes/${encodeURIComponent(appObjectId)}/overview`,
        { params: { range } },
      );
      const data = response.data && response.data.data;
      return data && Array.isArray(data.processes) && data.health ? data : null;
    } catch (e) {
      // no such route answers 404 without a code; "App not found" has one
      if (e instanceof SashidoApiError && e.statusCode === 404 && e.code === undefined) {
        return null;
      }
      throw e;
    }
  }

  /** Parse Server versions apps may be created on or switched to */
  async listParseServerVersions(): Promise<ParseServerVersion[]> {
    const response = await this.client.get<{ data: ParseServerVersion[] }>(
      '/products/parse-server-versions',
    );
    return response.data.data;
  }

  /** Switches the app's Parse Server version; the API redeploys it */
  async changeParseServerVersion(appObjectId: string, imageTag: string): Promise<ParseServerVersion> {
    const response = await this.client.put<{ data: ParseServerVersion }>(
      `/apps/${encodeURIComponent(appObjectId)}/version`,
      { imageTag },
    );
    return response.data.data;
  }

  // Deploy App - POST /apps/{appObjectId}/deploy
  async deployApp(appObjectId: string, region?: string): Promise<void> {
    const params = region ? `?region=${encodeURIComponent(region)}` : '';
    await this.client.post(`/apps/${encodeURIComponent(appObjectId)}/deploy${params}`);
  }

  // Cancel Deployment - POST /apps/{appObjectId}/deploy/cancel
  async cancelDeployment(appObjectId: string, deploymentName: string, region?: string): Promise<void> {
    const params = region ? `?region=${encodeURIComponent(region)}` : '';
    await this.client.post(`/apps/${encodeURIComponent(appObjectId)}/deploy/cancel${params}`, { name: deploymentName });
  }

  // Get Active Deployment - GET /processes/{appObjectId}/latest-deployment
  // Returns the currently ACTIVE deployment (serving traffic)
  async getActiveDeployment(appObjectId: string): Promise<{
    deploymentName: string | null;
    deploymentNumber: number | null;
    processes: Record<string, unknown[]>;
  }> {
    const response = await this.client.get<Record<string, unknown[]>>(`/processes/${encodeURIComponent(appObjectId)}/latest-deployment`);
    const processes = response.data;

    let deploymentName: string | null = null;
    let deploymentNumber: number | null = null;

    // Extract deployment name from first hostname key
    // Hostname format: parse-server-deployment-24-pod123 -> deployment name: parse-server-deployment-24
    const hostnames = Object.keys(processes);

    if (hostnames.length > 0 && hostnames[0]) {
      const hostname = hostnames[0];
      // Remove last segment (pod ID) to get deployment name
      const lastDash = hostname.lastIndexOf('-');
      deploymentName = lastDash > 0 ? hostname.slice(0, lastDash) : hostname;

      // Extract deployment number from deployment name
      // parse-server-deployment-24 -> 24
      const match = deploymentName.match(/-(\d+)$/);
      if (match && match[1]) {
        deploymentNumber = parseInt(match[1], 10);
      }
    }

    return { deploymentName, deploymentNumber, processes };
  }

  // Get Running Deployment - the deployment currently being deployed (ACTIVE + 1)
  async getRunningDeployment(appObjectId: string): Promise<{
    deploymentName: string | null;
    deploymentNumber: number | null;
    activeDeploymentNumber: number | null;
  }> {
    const active = await this.getActiveDeployment(appObjectId);

    let deploymentName: string | null = null;
    let deploymentNumber: number | null = null;

    if (active.deploymentNumber !== null) {
      deploymentNumber = active.deploymentNumber + 1;
      deploymentName = `parse-server-deployment-${deploymentNumber}`;
    }

    return {
      deploymentName,
      deploymentNumber,
      activeDeploymentNumber: active.deploymentNumber,
    };
  }

  // Builds - GET /apps/{appObjectId}/builds
  async listBuilds(appObjectId: string, limit?: number): Promise<Build[]> {
    const params = limit ? `?limit=${encodeURIComponent(String(limit))}` : '';
    const response = await this.client.get<{ data: Build[] }>(`/apps/${encodeURIComponent(appObjectId)}/builds${params}`);
    return response.data.data;
  }

  // Trigger Build - POST /apps/{appObjectId}/build
  async triggerBuild(appObjectId: string, region?: string): Promise<void> {
    const params = region ? `?region=${encodeURIComponent(region)}` : '';
    await this.client.post(`/apps/${encodeURIComponent(appObjectId)}/build${params}`);
  }

  // Cancel Build - POST /apps/{appObjectId}/build/cancel
  async cancelBuild(appObjectId: string, buildName: string, region?: string): Promise<void> {
    const params = region ? `?region=${encodeURIComponent(region)}` : '';
    await this.client.post(`/apps/${encodeURIComponent(appObjectId)}/build/cancel${params}`, { name: buildName });
  }

  // App Settings - GET/PATCH /apps/{appObjectId}/settings
  async getAppSettings(appObjectId: string): Promise<AppSettingsView> {
    const response = await this.client.get<{ data: AppSettingsView }>(`/apps/${encodeURIComponent(appObjectId)}/settings`);
    return response.data.data;
  }

  async updateAppSettings(appObjectId: string, patch: SettingsPatch, why?: string): Promise<SettingsUpdate> {
    const response = await this.client.patch<{ data: SettingsUpdate }>(`/apps/${encodeURIComponent(appObjectId)}/settings`, why ? { ...patch, why } : patch);
    return response.data.data;
  }

  // Saved views of the Data browser - GET/POST /apps/{appObjectId}/views, PATCH/DELETE /apps/{appObjectId}/views/{viewId}
  async listViews(appObjectId: string, className?: string): Promise<ViewsList> {
    const query = className ? `?className=${encodeURIComponent(className)}` : '';
    const response = await this.client.get<{ data: ViewsList }>(`/apps/${encodeURIComponent(appObjectId)}/views${query}`);
    return response.data.data;
  }

  async createView(appObjectId: string, view: ViewInput): Promise<SavedView> {
    const response = await this.client.post<{ data: SavedView }>(`/apps/${encodeURIComponent(appObjectId)}/views`, view);
    return response.data.data;
  }

  async changeView(appObjectId: string, viewId: string, changes: ViewInput): Promise<SavedView> {
    const response = await this.client.patch<{ data: SavedView }>(`/apps/${encodeURIComponent(appObjectId)}/views/${encodeURIComponent(viewId)}`, changes);
    return response.data.data;
  }

  async deleteView(appObjectId: string, viewId: string): Promise<void> {
    await this.client.delete(`/apps/${encodeURIComponent(appObjectId)}/views/${encodeURIComponent(viewId)}`);
  }

  // How fields are shown in the Data browser - GET /apps/{appObjectId}/fields, PUT /apps/{appObjectId}/fields/{className}/{field}
  async listFieldSettings(appObjectId: string, className?: string): Promise<{ fields: FieldSetting[] }> {
    const query = className ? `?className=${encodeURIComponent(className)}` : '';
    const response = await this.client.get<{ data: { fields: FieldSetting[] } }>(`/apps/${encodeURIComponent(appObjectId)}/fields${query}`);
    return response.data.data;
  }

  async setFieldSetting(appObjectId: string, className: string, field: string, setting: FieldSettingInput): Promise<FieldSettingSaved> {
    const response = await this.client.put<{ data: FieldSettingSaved }>(
      `/apps/${encodeURIComponent(appObjectId)}/fields/${encodeURIComponent(className)}/${encodeURIComponent(field)}`,
      setting,
    );
    return response.data.data;
  }

  // Indexes of a class - GET/POST /apps/{appObjectId}/indexes/{className}, POST .../check, DELETE .../{name}
  async listIndexes(appObjectId: string, className: string): Promise<ClassIndexes> {
    const response = await this.client.get<{ data: ClassIndexes }>(`/apps/${encodeURIComponent(appObjectId)}/indexes/${encodeURIComponent(className)}`);
    return response.data.data;
  }

  async checkIndex(appObjectId: string, className: string, fields: IndexFieldInput[]): Promise<IndexCheck> {
    const response = await this.client.post<{ data: IndexCheck }>(`/apps/${encodeURIComponent(appObjectId)}/indexes/${encodeURIComponent(className)}/check`, { fields });
    return response.data.data;
  }

  async createIndex(appObjectId: string, className: string, fields: IndexFieldInput[], why: string): Promise<IndexCreated> {
    const response = await this.client.post<{ data: IndexCreated }>(`/apps/${encodeURIComponent(appObjectId)}/indexes/${encodeURIComponent(className)}`, { fields, why });
    return response.data.data;
  }

  async deleteIndex(appObjectId: string, className: string, name: string): Promise<{ removed: boolean }> {
    const response = await this.client.delete<{ data: { removed: boolean } }>(
      `/apps/${encodeURIComponent(appObjectId)}/indexes/${encodeURIComponent(className)}/${encodeURIComponent(name)}`,
    );
    return response.data.data;
  }

  // After a field or a class was deleted: how it was shown, and what the app's server checked for it
  async forgetFieldSetting(appObjectId: string, className: string, field: string): Promise<void> {
    await this.client.delete(`/apps/${encodeURIComponent(appObjectId)}/fields/${encodeURIComponent(className)}/${encodeURIComponent(field)}`);
  }

  async forgetClassFieldSettings(appObjectId: string, className: string): Promise<void> {
    await this.client.delete(`/apps/${encodeURIComponent(appObjectId)}/fields/${encodeURIComponent(className)}`);
  }

  // Feedback to SashiDo's team - POST /feedback
  async sendFeedback(feedback: { kind: string; about: string; text: string; appObjectId?: string; mayReply?: boolean }): Promise<{ id: string }> {
    const response = await this.client.post<{ data: { id: string } }>(`/feedback`, feedback);
    return response.data.data;
  }

  // Custom domain - GET/PUT/DELETE /apps/{appObjectId}/domain
  async getCustomDomain(appObjectId: string): Promise<CustomDomain> {
    const response = await this.client.get<{ data: CustomDomain }>(`/apps/${encodeURIComponent(appObjectId)}/domain`);
    return response.data.data;
  }

  async setCustomDomain(appObjectId: string, body: { hostName: string; letsEncrypt?: boolean; why?: string }): Promise<CustomDomain> {
    const response = await this.client.put<{ data: CustomDomain }>(`/apps/${encodeURIComponent(appObjectId)}/domain`, body);
    return response.data.data;
  }

  async removeCustomDomain(appObjectId: string): Promise<CustomDomain> {
    const response = await this.client.delete<{ data: CustomDomain }>(`/apps/${encodeURIComponent(appObjectId)}/domain`);
    return response.data.data;
  }

  // The code draft - /apps/{appObjectId}/code (see ./code.ts)
  async getCodeDraft(appObjectId: string): Promise<CodeDraft> {
    const response = await this.client.get<{ data: CodeDraft }>(`/apps/${encodeURIComponent(appObjectId)}/code`);
    return response.data.data;
  }

  /** A file of the draft; null when the draft does not hold it */
  async readCodeFile(appObjectId: string, path: string): Promise<DraftFile | null> {
    try {
      const response = await this.client.get<{ data: DraftFile }>(`/apps/${encodeURIComponent(appObjectId)}/code/files`, {
        params: { path },
      });
      return response.data.data;
    } catch (error) {
      if (error instanceof SashidoApiError && error.statusCode === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * A file as the app's repository has it, whatever the draft put in its
   * place in the running app; null when the app's container cannot tell
   * (an older image, more than one container, no answer)
   */
  async readRepositoryFile(appObjectId: string, path: string): Promise<RepositoryFile | null> {
    try {
      const response = await this.client.get<{ data: RepositoryFile }>(`/apps/${encodeURIComponent(appObjectId)}/code/base`, {
        params: { path },
      });
      return response.data.data;
    } catch (error) {
      if (error instanceof SashidoApiError && (error.statusCode === 409 || error.statusCode === 404)) {
        return null;
      }
      throw error;
    }
  }

  async writeCodeFile(
    appObjectId: string,
    file: { path: string; content: string; encoding?: string },
  ): Promise<DraftChange> {
    const response = await this.client.put<{ data: DraftChange }>(`/apps/${encodeURIComponent(appObjectId)}/code/files`, file);
    return response.data.data;
  }

  async deleteCodeFile(appObjectId: string, path: string): Promise<DraftChange> {
    const response = await this.client.delete<{ data: DraftChange }>(`/apps/${encodeURIComponent(appObjectId)}/code/files`, {
      params: { path },
    });
    return response.data.data;
  }

  async discardCodeDraft(appObjectId: string): Promise<DraftChange> {
    const response = await this.client.post<{ data: DraftChange }>(`/apps/${encodeURIComponent(appObjectId)}/code/discard`);
    return response.data.data;
  }

  async updateCodeSettings(appObjectId: string, patch: Partial<DraftSettings>): Promise<DraftSettings> {
    const response = await this.client.patch<{ data: DraftSettings }>(
      `/apps/${encodeURIComponent(appObjectId)}/code/settings`,
      patch,
    );
    return response.data.data;
  }

  /** Starts loading the draft into the app's container; follow with getCodeOperation */
  async applyCodeDraft(appObjectId: string): Promise<CodeOperation> {
    const response = await this.client.post<{ data: CodeOperation }>(`/apps/${encodeURIComponent(appObjectId)}/code/apply`);
    return response.data.data;
  }

  /** Starts putting the draft into the app's repository as one commit */
  async publishCodeDraft(appObjectId: string, message?: string, untested?: boolean): Promise<CodeOperation | PublishWaits> {
    const response = await this.client.post<{ data: CodeOperation | PublishWaits }>(
      `/apps/${encodeURIComponent(appObjectId)}/code/publish`,
      { ...(message ? { message } : {}), ...(untested ? { untested: true } : {}) },
    );
    return response.data.data;
  }

  /** Starts the app's own tests in its container, with the draft's code in place */
  async testCodeDraft(appObjectId: string): Promise<CodeOperation> {
    const response = await this.client.post<{ data: CodeOperation }>(`/apps/${encodeURIComponent(appObjectId)}/code/test`);
    return response.data.data;
  }

  /** Starts a restart of the app's processes, in place */
  async restartApp(appObjectId: string, processes?: string[]): Promise<CodeOperation> {
    const response = await this.client.post<{ data: CodeOperation }>(
      `/apps/${encodeURIComponent(appObjectId)}/restart`,
      processes ? { processes } : {},
    );
    return response.data.data;
  }

  /** @param operationId an operation's id, or "latest"; null when there is none */
  async getCodeOperation(appObjectId: string, operationId: string): Promise<CodeOperation | null> {
    try {
      const response = await this.client.get<{ data: CodeOperation }>(
        `/apps/${encodeURIComponent(appObjectId)}/code/operations/${encodeURIComponent(operationId)}`,
      );
      return response.data.data || null;
    } catch (error) {
      if (error instanceof SashidoApiError && error.statusCode === 404) {
        return null;
      }
      throw error;
    }
  }

  // Push drafts - /apps/{appObjectId}/push/drafts: a push that is written
  // and not sent. Reading needs apps:read, writing data:write. The person
  // sends a draft from the dashboard; no call here does.
  private draftsPath(appObjectId: string, draftId?: string): string {
    const drafts = `/apps/${encodeURIComponent(appObjectId)}/push/drafts`;
    return draftId === undefined ? drafts : `${drafts}/${encodeURIComponent(draftId)}`;
  }

  /** The drafts that are not sent or discarded, the newest first */
  async listPushDrafts(appObjectId: string): Promise<PushDraft[]> {
    const response = await this.client.get<{ data: PushDraft[] }>(this.draftsPath(appObjectId));
    return (response.data && response.data.data) || [];
  }

  /** One draft, in whatever state: draft, waiting, sent or discarded */
  async getPushDraft(appObjectId: string, draftId: string): Promise<PushDraft> {
    const response = await this.client.get<{ data: PushDraft }>(this.draftsPath(appObjectId, draftId));
    return response.data.data;
  }

  async createPushDraft(appObjectId: string, body: PushDraftBody): Promise<PushDraft> {
    const response = await this.client.post<{ data: PushDraft }>(this.draftsPath(appObjectId), body);
    return response.data.data;
  }

  /** Writes the draft again, whole: what is left out is no longer in it */
  async updatePushDraft(appObjectId: string, draftId: string, body: PushDraftBody): Promise<PushDraft> {
    const response = await this.client.put<{ data: PushDraft }>(this.draftsPath(appObjectId, draftId), body);
    return response.data.data;
  }

  /** Marks it discarded; the API lets a token discard only a draft it wrote */
  async discardPushDraft(appObjectId: string, draftId: string): Promise<PushDraft> {
    const response = await this.client.delete<{ data: PushDraft }>(this.draftsPath(appObjectId, draftId));
    return response.data.data;
  }

  // Environment Variables - GET /apps/{appObjectId}/env
  async listEnvVars(appObjectId: string): Promise<EnvVariable[]> {
    const response = await this.client.get<{ data: EnvVariable[] }>(`/apps/${encodeURIComponent(appObjectId)}/env`);
    return response.data.data;
  }

  // Update Environment Variables - PUT /apps/{appObjectId}/env
  async updateEnvVars(appObjectId: string, env: EnvVariable[]): Promise<void> {
    await this.client.put(`/apps/${encodeURIComponent(appObjectId)}/env`, { env });
  }

  // Scale App - PUT /apps/{appObjectId}/scale
  async setScale(appObjectId: string, scale: ScaleConfig, region?: string): Promise<void> {
    const params = region ? `?region=${encodeURIComponent(region)}` : '';
    await this.client.put(`/apps/${encodeURIComponent(appObjectId)}/scale${params}`, scale);
  }

  // Update App Name - PUT /apps/{appObjectId}/name
  async updateAppName(appObjectId: string, name: string): Promise<void> {
    await this.client.put(`/apps/${encodeURIComponent(appObjectId)}/name`, { name });
  }

  // Set High Availability - PUT /apps/{appObjectId}/highAvailability
  async setHighAvailability(appObjectId: string, enabled: boolean): Promise<void> {
    await this.client.put(`/apps/${encodeURIComponent(appObjectId)}/highAvailability`, { enabled });
  }

  // List available Parse Server engines - GET /products/parse-server-engines
  async listEngines(): Promise<ParseServerEngine[]> {
    const response = await this.client.get<{ data: ParseServerEngine[] }>('/products/parse-server-engines');
    return response.data.data;
  }

  // Set engine for an app - PUT /apps/{appObjectId}/engine
  async setEngine(
    appObjectId: string,
    engineName: string,
    billingPolicy: 'monthly' | 'hourly',
    region?: string
  ): Promise<void> {
    const params = region ? `?region=${encodeURIComponent(region)}` : '';
    await this.client.put(`/apps/${encodeURIComponent(appObjectId)}/engine${params}`, {
      name: engineName,
      billingPolicy,
    });
  }

  // Requests, traffic and storage by day - GET /apps/{id}/metrics/summary
  // null when the API doesn't have the route yet
  async getAppMetricsSummary(appObjectId: string, days: number): Promise<AppMetricsSummary | null> {
    try {
      const response = await this.client.get<{ data: AppMetricsSummary }>(
        `/apps/${encodeURIComponent(appObjectId)}/metrics/summary`,
        { params: { days } },
      );
      const data = response.data && response.data.data;
      return data && Array.isArray(data.metrics) ? data : null;
    } catch (e) {
      if (e instanceof SashidoApiError && e.statusCode === 404 && e.code === undefined) {
        return null;
      }
      throw e;
    }
  }

  // What is known about an app - GET /apps/{id}/memory
  async getAppMemory(appObjectId: string): Promise<AppMemory> {
    const response = await this.client.get<{ data: AppMemory }>(`/apps/${encodeURIComponent(appObjectId)}/memory`);
    return response.data.data;
  }

  // Remembers one thing - POST /apps/{id}/memory
  async addAppMemory(appObjectId: string, body: { kind: string; text: string; why?: string; agreed?: boolean }): Promise<AppMemoryChange> {
    const response = await this.client.post<{ data: AppMemoryChange }>(`/apps/${encodeURIComponent(appObjectId)}/memory`, body);
    return response.data.data;
  }

  // Rewrites or retires a note - PATCH /apps/{id}/memory/{noteId}
  async reviseAppMemory(
    appObjectId: string,
    noteId: string,
    body: { text?: string; why?: string; retire?: boolean; reason?: string; agreed?: boolean },
  ): Promise<AppMemoryChange> {
    const response = await this.client.patch<{ data: AppMemoryChange }>(
      `/apps/${encodeURIComponent(appObjectId)}/memory/${encodeURIComponent(noteId)}`,
      body,
    );
    return response.data.data;
  }

  // The dashboards of an app - GET /apps/{id}/dashboards
  async listDashboards(appObjectId: string): Promise<DashboardList> {
    const response = await this.client.get<{ data: DashboardList }>(`/apps/${encodeURIComponent(appObjectId)}/dashboards`);
    return response.data.data;
  }

  // One dashboard with its description - GET /apps/{id}/dashboards/{dashboardId}
  async getDashboard(appObjectId: string, dashboardId: string): Promise<Dashboard> {
    const response = await this.client.get<{ data: Dashboard }>(
      `/apps/${encodeURIComponent(appObjectId)}/dashboards/${encodeURIComponent(dashboardId)}`,
    );
    return response.data.data;
  }

  // What each widget shows now - GET /apps/{id}/dashboards/{dashboardId}/values
  // draft: the numbers of the draft, not of what was kept
  async getDashboardValues(appObjectId: string, dashboardId: string, draft = false): Promise<DashboardValues> {
    const response = await this.client.get<{ data: DashboardValues }>(
      `/apps/${encodeURIComponent(appObjectId)}/dashboards/${encodeURIComponent(dashboardId)}/values${draft ? '?draft=true' : ''}`,
    );
    return response.data.data;
  }

  // A new dashboard - POST /apps/{id}/dashboards
  async createDashboard(appObjectId: string, body: DashboardBody): Promise<Dashboard> {
    const response = await this.client.post<{ data: Dashboard }>(`/apps/${encodeURIComponent(appObjectId)}/dashboards`, body);
    return response.data.data;
  }

  // Replaces a dashboard's description - PUT /apps/{id}/dashboards/{dashboardId}
  async changeDashboard(appObjectId: string, dashboardId: string, body: DashboardBody): Promise<Dashboard> {
    const response = await this.client.put<{ data: Dashboard }>(
      `/apps/${encodeURIComponent(appObjectId)}/dashboards/${encodeURIComponent(dashboardId)}`,
      body,
    );
    return response.data.data;
  }

  // The order the dashboards are listed in - POST /apps/{id}/dashboards/order
  async arrangeDashboards(appObjectId: string, ids: string[]): Promise<DashboardList> {
    const response = await this.client.post<{ data: DashboardList }>(`/apps/${encodeURIComponent(appObjectId)}/dashboards/order`, { ids });
    return response.data.data;
  }

  // Deletes a dashboard - DELETE /apps/{id}/dashboards/{dashboardId}
  async deleteDashboard(appObjectId: string, dashboardId: string): Promise<void> {
    await this.client.delete(`/apps/${encodeURIComponent(appObjectId)}/dashboards/${encodeURIComponent(dashboardId)}`);
  }

  // The person's apps and which of them this token reaches - GET /requests/apps
  async askableApps(): Promise<AskableApp[]> {
    const response = await this.client.get<{ data: AskableApp[] }>('/requests/apps');
    return response.data.data;
  }

  // Asks the person for an app or for a secret - POST /requests
  async createRequest(body: { kind: 'app_access' | 'secret'; appObjectId: string; name?: string; why?: string }): Promise<AssistantRequest> {
    const response = await this.client.post<{ data: AssistantRequest }>('/requests', body);
    return response.data.data;
  }

  // How a request to the person stands - GET /requests/{id}
  async getRequest(requestId: string): Promise<AssistantRequest> {
    const response = await this.client.get<{ data: AssistantRequest }>(`/requests/${encodeURIComponent(requestId)}`);
    return response.data.data;
  }

  // The access token: scopes, apps, expiry and user - GET /tokens/current
  async getTokenInfo(): Promise<TokenInfo> {
    const response = await this.client.get<{ data: TokenInfo }>('/tokens/current');
    return response.data.data;
  }

  // The last lines of a build's log - GET /apps/{id}/builds/{buildId}/log
  async getBuildLog(appObjectId: string, buildId: string, lines?: number): Promise<BuildLog> {
    const response = await this.client.get<{ data: BuildLog }>(
      `/apps/${encodeURIComponent(appObjectId)}/builds/${encodeURIComponent(buildId)}/log`,
      { params: lines ? { lines } : {} },
    );
    return response.data.data;
  }

  // Changes made through the API are recorded in the account's activity by
  // the API itself (the Parse proxy logs every write), so nothing is sent.
  async logActivity(
    activityType:
      | 'create_job'
      | 'delete_job'
      | 'run_job'
      | 'create_function_webhook'
      | 'update_function_webhook'
      | 'delete_function_webhook'
      | 'create_trigger_webhook'
      | 'update_trigger_webhook'
      | 'delete_trigger_webhook',
    _message: string
  ): Promise<void> {
    void activityType;
  }
}
