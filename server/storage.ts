import fs from 'fs';
import path from 'path';

export type AccountRole = 'ROOM_ADMIN' | 'ROOM_MEMBER';
export type GroupRole = 'GROUP_ADMIN' | 'MEMBER';
export type SplitType = 'EQUAL' | 'CUSTOM' | 'PERCENTAGE' | 'EXCLUDED';
export type VerificationStatus = 'PENDING_VERIFICATION' | 'VERIFIED' | 'CHANGES_REQUESTED';
export type SettlementStatus = 'PENDING' | 'MARKED_PAID' | 'CONFIRMED' | 'DISPUTED';

export interface DbUser {
  id: number;
  fullName: string;
  email: string;
  phoneNumber: string;
  upiId: string;
  accountRole: AccountRole;
  qrCodeDataUrl: string | null;
  tourCompleted: boolean;
  emailVerified?: boolean;
  activationTokenHash?: string | null;
  activationExpiresAt?: string | null;
  resetTokenHash?: string | null;
  resetExpiresAt?: string | null;
  passwordHash: string;
  active: boolean;
  createdAt: string;
}

export interface DbGroup {
  id: number;
  groupName: string;
  addressLabel: string;
  inviteCode: string;
  monthlyBudgetTarget: number;
  currencyCode: string;
  createdByUserId: number;
  createdAt: string;
}

export interface DbGroupMember {
  id: number;
  groupId: number;
  userId: number;
  role: GroupRole;
  active: boolean;
  joinedAt: string;
  leftAt: string | null;
}

export interface DbRoomInvitation {
  id: number;
  groupId: number;
  invitedByUserId: number;
  invitedEmail: string;
  invitedName: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED';
  createdAt: string;
  respondedAt: string | null;
}

export interface DbCategory {
  id: number;
  name: string;
  isGroceryCategory: boolean;
  description: string;
}

export interface DbExpense {
  id: number;
  groupId: number;
  title: string;
  amount: number;
  categoryId: number;
  expenseDate: string;
  paidByUserId: number;
  splitType: SplitType;
  verificationStatus: VerificationStatus;
  verifiedByUserId: number | null;
  verifiedAt: string | null;
  verificationNote: string;
  description: string;
  receiptDataUrl: string | null;
  deleted: boolean;
  createdAt: string;
}

export interface DbExpenseSplit {
  id: number;
  expenseId: number;
  userId: number;
  shareAmount: number;
  sharePercentage: number | null;
  excluded: boolean;
}

export interface DbContribution {
  id: number;
  groupId: number;
  userId: number;
  amount: number;
  contributionMonth: string;
  contributionDate: string;
  fundType: string;
  notes: string;
  createdAt: string;
}

export interface DbSettlement {
  id: number;
  groupId: number;
  payerUserId: number;
  receiverUserId: number;
  amount: number;
  status: SettlementStatus;
  settlementMonth: string;
  paymentMethod: string;
  referenceNote: string;
  idempotencyKey: string | null;
  markedPaidAt: string | null;
  confirmedAt: string | null;
  createdAt: string;
}

export interface DbNotification {
  id: number;
  userId: number;
  groupId: number | null;
  title: string;
  message: string;
  notificationType: string;
  targetTab: string;
  read: boolean;
  createdAt: string;
}

export interface DbAuditLog {
  id: number;
  groupId: number | null;
  actorUserId: number;
  entityType: string;
  entityId: number;
  action: string;
  details: string;
  createdAt: string;
}

export interface SplitNestDb {
  counters: Record<string, number>;
  users: DbUser[];
  groups: DbGroup[];
  groupMembers: DbGroupMember[];
  invitations: DbRoomInvitation[];
  categories: DbCategory[];
  expenses: DbExpense[];
  expenseSplits: DbExpenseSplit[];
  contributions: DbContribution[];
  settlements: DbSettlement[];
  notifications: DbNotification[];
  auditLogs: DbAuditLog[];
}

export interface StoredSession {
  tokenHash: string;
  userId: number;
  expiresAt: string;
}

export type StorageMode = 'redis' | 'local' | 'tmp';

const LEDGER_REDIS_KEY = 'splitnest:ledger:v1';
const SESSIONS_REDIS_KEY = 'splitnest:sessions:v1';

let warnedTmpFallback = false;

function getRedisCredentials(): { url: string; token: string } | null {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (url && token && !url.startsWith('MY_') && !token.startsWith('MY_')) {
    return { url: url.replace(/\/+$/, ''), token };
  }
  return null;
}

function isServerlessReadOnlyEnv(): boolean {
  return process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
}

export function getStorageMode(): StorageMode {
  if (getRedisCredentials()) return 'redis';
  if (isServerlessReadOnlyEnv()) return 'tmp';
  return 'local';
}

function getDataPaths() {
  const mode = getStorageMode();
  const dataDir =
    mode === 'tmp'
      ? path.join('/tmp', 'splitnest-data')
      : path.resolve(process.cwd(), 'data');
  if (mode === 'tmp' && !warnedTmpFallback) {
    warnedTmpFallback = true;
    console.warn(
      '[SplitNest] Running on Vercel without KV_REST_API_URL/UPSTASH_REDIS_REST_URL. Falling back to ephemeral /tmp storage.'
    );
  }
  return {
    dataDir,
    dbPath: path.join(dataDir, 'splitnest-ledger.json'),
    sessionsPath: path.join(dataDir, 'sessions.json'),
  };
}

/**
 * Clean production database initialization: zero seeded users, groups, expenses, or fake balances.
 * Only static household expense categories are pre-populated.
 */
export function createCleanDatabase(): SplitNestDb {
  const categories: DbCategory[] = [
    { id: 1, name: 'Groceries', isGroceryCategory: true, description: 'Monthly staples, rice, oil, pulses, and supermarket items' },
    { id: 2, name: 'Vegetables', isGroceryCategory: true, description: 'Fresh vegetables and fruits' },
    { id: 3, name: 'Milk', isGroceryCategory: true, description: 'Daily dairy, milk, curd, and bread' },
    { id: 4, name: 'Electricity', isGroceryCategory: false, description: 'Monthly electricity bill' },
    { id: 5, name: 'Rent', isGroceryCategory: false, description: 'Shared flat or room monthly rent' },
    { id: 6, name: 'Internet', isGroceryCategory: false, description: 'Broadband Wi-Fi and fiber connection' },
    { id: 7, name: 'Maintenance', isGroceryCategory: false, description: 'Water purifier, maid, and society upkeep' },
    { id: 8, name: 'Cooking Gas', isGroceryCategory: false, description: 'LPG cylinder refill' },
  ];

  return {
    counters: {
      users: 1,
      groups: 1,
      groupMembers: 1,
      invitations: 1,
      categories: 9,
      expenses: 1,
      expenseSplits: 1,
      contributions: 1,
      settlements: 1,
      notifications: 1,
      auditLogs: 1,
    },
    users: [],
    groups: [],
    groupMembers: [],
    invitations: [],
    categories,
    expenses: [],
    expenseSplits: [],
    contributions: [],
    settlements: [],
    notifications: [],
    auditLogs: [],
  };
}

function normalizeDb(parsed: Partial<SplitNestDb>): SplitNestDb {
  return {
    ...createCleanDatabase(),
    ...parsed,
    users: (parsed.users || []).map((u) => ({
      ...u,
      emailVerified: u.emailVerified ?? true,
      activationTokenHash: u.activationTokenHash ?? null,
      activationExpiresAt: u.activationExpiresAt ?? null,
      resetTokenHash: u.resetTokenHash ?? null,
      resetExpiresAt: u.resetExpiresAt ?? null,
    })),
    invitations: parsed.invitations || [],
    notifications: parsed.notifications || [],
  };
}

async function redisCommand<T = unknown>(command: unknown[]): Promise<T> {
  const creds = getRedisCredentials();
  if (!creds) {
    throw new Error('Redis REST credentials are not configured.');
  }
  const res = await fetch(creds.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`KV/Redis request failed (${res.status}): ${errText}`);
  }
  const payload = (await res.json()) as { result?: T; error?: string };
  if (payload.error) {
    throw new Error(`KV/Redis error: ${payload.error}`);
  }
  return payload.result as T;
}

export async function loadDb(): Promise<SplitNestDb> {
  const mode = getStorageMode();
  if (mode === 'redis') {
    const raw = await redisCommand<string | null>(['GET', LEDGER_REDIS_KEY]);
    if (!raw) {
      const clean = createCleanDatabase();
      await redisCommand(['SET', LEDGER_REDIS_KEY, JSON.stringify(clean)]);
      return clean;
    }
    const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<SplitNestDb>;
    return normalizeDb(parsed);
  }

  const { dataDir, dbPath } = getDataPaths();
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(dbPath)) {
    const clean = createCleanDatabase();
    fs.writeFileSync(dbPath, JSON.stringify(clean, null, 2), 'utf8');
    return clean;
  }
  const raw = fs.readFileSync(dbPath, 'utf8');
  const parsed = JSON.parse(raw) as Partial<SplitNestDb>;
  return normalizeDb(parsed);
}

export async function saveDb(db: SplitNestDb): Promise<void> {
  const mode = getStorageMode();
  if (mode === 'redis') {
    await redisCommand(['SET', LEDGER_REDIS_KEY, JSON.stringify(db)]);
    return;
  }

  const { dataDir, dbPath } = getDataPaths();
  fs.mkdirSync(dataDir, { recursive: true });
  const tmpPath = `${dbPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, dbPath);
}

export async function loadSessions(): Promise<StoredSession[]> {
  const now = Date.now();
  const mode = getStorageMode();
  if (mode === 'redis') {
    try {
      const raw = await redisCommand<string | null>(['GET', SESSIONS_REDIS_KEY]);
      if (!raw) return [];
      const list = (typeof raw === 'string' ? JSON.parse(raw) : raw) as StoredSession[];
      return list.filter((s) => s.tokenHash && s.userId && new Date(s.expiresAt).getTime() > now);
    } catch {
      return [];
    }
  }

  const { dataDir, sessionsPath } = getDataPaths();
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(sessionsPath)) return [];
  try {
    const raw = fs.readFileSync(sessionsPath, 'utf8');
    return (JSON.parse(raw) as StoredSession[]).filter(
      (s) => s.tokenHash && s.userId && new Date(s.expiresAt).getTime() > now
    );
  } catch {
    return [];
  }
}

export async function saveSessions(list: StoredSession[]): Promise<void> {
  const mode = getStorageMode();
  if (mode === 'redis') {
    await redisCommand(['SET', SESSIONS_REDIS_KEY, JSON.stringify(list)]);
    return;
  }

  const { dataDir, sessionsPath } = getDataPaths();
  fs.mkdirSync(dataDir, { recursive: true });
  const tmp = `${sessionsPath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmp, sessionsPath);
}
