import {
  AdminSessionRecord,
  AuditEventRecord,
  DeletionRequestRecord,
  UserProfile,
} from '../types/data';
import { PLAN_DEFINITIONS } from './plans';

export type HostingPlatform = 'firebase' | 'aws' | 'vercel_supabase' | 'gcp_sql' | 'local';

export interface RealFinancialSummary {
  daily: number;
  monthly: number;
  yearly: number;
  activePaidCount: number;
}

export interface StorageConsumerRow {
  id: string;
  category: string;
  destination: string;
  bytes: number;
  formattedSize: string;
  retention: string;
}

export interface RealHealthMetrics {
  avgHealthScore: number;
  successRatePct: number;
  totalUsedBytes: number;
  formattedTotalUsed: string;
  quotaBytes: number;
  formattedQuota: string;
  platformDescription: string;
  rows: StorageConsumerRow[];
}

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;
const TB = 1024 * GB;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < KB) return `${Math.round(bytes)} B`;
  if (bytes < MB) return `${(bytes / KB).toFixed(1)} KB`;
  if (bytes < GB) return `${(bytes / MB).toFixed(1)} MB`;
  if (bytes < TB) return `${(bytes / GB).toFixed(2)} GB`;
  return `${(bytes / TB).toFixed(2)} TB`;
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  return Number.isInteger(amount)
    ? `$${amount.toLocaleString('en-US')}`
    : `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function computeRealFinancials(users: UserProfile[]): RealFinancialSummary {
  let monthly = 0;
  let yearly = 0;
  let activePaidCount = 0;

  for (const user of users) {
    if (user.planStatus !== 'active' || !user.plan || user.plan === 'free') {
      continue;
    }
    const planDef = PLAN_DEFINITIONS.find((p) => p.id === user.plan);
    if (!planDef || planDef.monthlyPrice <= 0) continue;

    activePaidCount += 1;
    const effectiveMonthly =
      user.billingCycle === 'annual' ? planDef.annualPrice : planDef.monthlyPrice;
    monthly += effectiveMonthly;
    yearly += effectiveMonthly * 12;
  }

  const daily = monthly > 0 ? Math.round((monthly / 30) * 100) / 100 : 0;
  return {
    daily,
    monthly: Math.round(monthly * 100) / 100,
    yearly: Math.round(yearly * 100) / 100,
    activePaidCount,
  };
}

const PLATFORM_QUOTAS: Record<
  HostingPlatform,
  {
    quotaBytes: number;
    formattedQuota: string;
    description: string;
    destinations: Record<'raw' | 'records' | 'audit' | 'exports' | 'telemetry', string>;
  }
> = {
  firebase: {
    quotaBytes: 500 * GB,
    formattedQuota: '500 GB',
    description: 'Google Cloud Firestore & Storage Buckets',
    destinations: {
      raw: 'Cloud Storage Buckets / Active Sessions',
      records: 'Cloud Firestore (User & Session Docs)',
      audit: 'Cloud Firestore (Audit & Deletion Logs)',
      exports: 'Browser Session Memory / Export Cache',
      telemetry: 'Server Health & Error Boundaries',
    },
  },
  aws: {
    quotaBytes: 1 * TB,
    formattedQuota: '1 TB',
    description: 'Amazon RDS & S3 Object Storage',
    destinations: {
      raw: 'Amazon S3 Object Store',
      records: 'Amazon RDS PostgreSQL (Table Rows)',
      audit: 'RDS Audit Log Tables',
      exports: 'S3 Artifacts Bucket / Cache',
      telemetry: 'CloudWatch Log Groups',
    },
  },
  vercel_supabase: {
    quotaBytes: 100 * GB,
    formattedQuota: '100 GB',
    description: 'Vercel Serverless Blob & Supabase DB',
    destinations: {
      raw: 'Vercel Serverless Blob Store',
      records: 'Supabase PostgreSQL (Relational DB)',
      audit: 'Supabase DB Audit Schemas',
      exports: 'Vercel Edge Cache',
      telemetry: 'Vercel Runtime Logs',
    },
  },
  gcp_sql: {
    quotaBytes: 2 * TB,
    formattedQuota: '2 TB',
    description: 'Google Cloud SQL PostgreSQL Instance & WAL',
    destinations: {
      raw: 'GCS Object Store',
      records: 'Cloud SQL PostgreSQL Instance',
      audit: 'Cloud SQL WAL & Audit Logs',
      exports: 'Cloud Storage Temporary Bucket',
      telemetry: 'Cloud Logging',
    },
  },
  local: {
    quotaBytes: 10 * GB,
    formattedQuota: '10 GB',
    description: 'Client Browser Storage & Local Cache',
    destinations: {
      raw: 'Browser Memory / Uploaded Buffer',
      records: 'Client Browser localStorage & Session Cache',
      audit: 'Local Session Activity Store',
      exports: 'Browser Generated Export Memory',
      telemetry: 'Local Error Boundary State',
    },
  },
};

export function computeRealHealthMetrics(params: {
  sessions: AdminSessionRecord[];
  users: UserProfile[];
  auditEvents: AuditEventRecord[];
  deletionRequests: DeletionRequestRecord[];
  hostingPlatform: HostingPlatform;
  activeWorkbookBytes?: number;
  localDraftBytes?: number;
  chartCacheBytes?: number;
}): RealHealthMetrics {
  const {
    sessions,
    users,
    auditEvents,
    deletionRequests,
    hostingPlatform,
    activeWorkbookBytes = 0,
    localDraftBytes = 0,
    chartCacheBytes = 0,
  } = params;

  const avgHealthScore =
    sessions.length > 0
      ? Math.round(
          (sessions.reduce((acc, s) => acc + (Number.isFinite(s.healthScore) ? s.healthScore : 0), 0) /
            sessions.length) *
            10,
        ) / 10
      : 0;

  const completedSessions = sessions.filter(
    (s) => s.inputRows >= 0 && s.cleanRows + s.excludedRows === s.inputRows,
  ).length;
  const successRatePct =
    sessions.length > 0 ? Math.round((completedSessions / sessions.length) * 1000) / 10 : 0;

  const sessionMetaBytes = sessions.reduce(
    (acc, s) => acc + JSON.stringify(s).length,
    0,
  );
  const userRecordBytes = users.reduce(
    (acc, u) => acc + JSON.stringify(u).length,
    0,
  );
  const auditBytes =
    auditEvents.reduce((acc, e) => acc + JSON.stringify(e).length, 0) +
    deletionRequests.reduce((acc, r) => acc + JSON.stringify(r).length, 0);

  const rawBytes = Math.max(0, Math.round(activeWorkbookBytes));
  const recordsBytes = Math.max(
    0,
    Math.round(sessionMetaBytes + userRecordBytes + (hostingPlatform === 'local' ? localDraftBytes : 0)),
  );
  const auditTrailBytes = Math.max(0, Math.round(auditBytes));
  const exportsBytes = Math.max(0, Math.round(chartCacheBytes));
  const telemetryBytes = 0;

  const platformInfo = PLATFORM_QUOTAS[hostingPlatform];
  const totalUsedBytes = rawBytes + recordsBytes + auditTrailBytes + exportsBytes + telemetryBytes;

  const rows: StorageConsumerRow[] = [
    {
      id: 'raw',
      category: 'Raw Spreadsheet File Buffers (.xlsx / .csv)',
      destination: platformInfo.destinations.raw,
      bytes: rawBytes,
      formattedSize: formatBytes(rawBytes),
      retention: 'Auto-purged after 24 hours',
    },
    {
      id: 'records',
      category: 'User Profiles & Session Metadata Records',
      destination: platformInfo.destinations.records,
      bytes: recordsBytes,
      formattedSize: formatBytes(recordsBytes),
      retention: 'Retained until manual user purge',
    },
    {
      id: 'audit',
      category: 'Audit Trails & Deletion Requests',
      destination: platformInfo.destinations.audit,
      bytes: auditTrailBytes,
      formattedSize: formatBytes(auditTrailBytes),
      retention: '90-day compliance retention',
    },
    {
      id: 'exports',
      category: 'Chart Image Cache & Export Artifacts',
      destination: platformInfo.destinations.exports,
      bytes: exportsBytes,
      formattedSize: formatBytes(exportsBytes),
      retention: 'Ephemeral session expiry',
    },
    {
      id: 'telemetry',
      category: 'System Debugging Telemetry & Error Logs',
      destination: platformInfo.destinations.telemetry,
      bytes: telemetryBytes,
      formattedSize: formatBytes(telemetryBytes),
      retention: '30-day rolling rotation',
    },
  ];

  return {
    avgHealthScore,
    successRatePct,
    totalUsedBytes,
    formattedTotalUsed: formatBytes(totalUsedBytes),
    quotaBytes: platformInfo.quotaBytes,
    formattedQuota: platformInfo.formattedQuota,
    platformDescription: platformInfo.description,
    rows,
  };
}
