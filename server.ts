import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  getMissingEmailSecrets,
  isEmailConfigured,
  sendActivationEmail,
  sendExpenseSplitNotificationEmail,
  sendPasswordResetEmail,
  sendRoomInvitationEmail,
  sendSettlementNotificationEmail,
  sendWelcomeVerifiedEmail,
} from './server/emailService.ts';

const toPaise = (val: number): number => Math.round(Number(val) * 100);
const fromPaise = (paise: number): number => Math.round(paise) / 100;
const round2 = (val: number): number => Math.round(Number(val) * 100) / 100;

type AccountRole = 'ROOM_ADMIN' | 'ROOM_MEMBER';
type GroupRole = 'GROUP_ADMIN' | 'MEMBER';
type SplitType = 'EQUAL' | 'CUSTOM' | 'PERCENTAGE' | 'EXCLUDED';
type VerificationStatus = 'PENDING_VERIFICATION' | 'VERIFIED' | 'CHANGES_REQUESTED';
type SettlementStatus = 'PENDING' | 'MARKED_PAID' | 'CONFIRMED' | 'DISPUTED';

interface DbUser {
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

interface DbGroup {
  id: number;
  groupName: string;
  addressLabel: string;
  inviteCode: string;
  monthlyBudgetTarget: number;
  currencyCode: string;
  createdByUserId: number;
  createdAt: string;
}

interface DbGroupMember {
  id: number;
  groupId: number;
  userId: number;
  role: GroupRole;
  active: boolean;
  joinedAt: string;
  leftAt: string | null;
}

interface DbRoomInvitation {
  id: number;
  groupId: number;
  invitedByUserId: number;
  invitedEmail: string;
  invitedName: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED';
  createdAt: string;
  respondedAt: string | null;
}

interface DbCategory {
  id: number;
  name: string;
  isGroceryCategory: boolean;
  description: string;
}

interface DbExpense {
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

interface DbExpenseSplit {
  id: number;
  expenseId: number;
  userId: number;
  shareAmount: number;
  sharePercentage: number | null;
  excluded: boolean;
}

interface DbContribution {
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

interface DbSettlement {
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

interface DbNotification {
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

interface DbAuditLog {
  id: number;
  groupId: number | null;
  actorUserId: number;
  entityType: string;
  entityId: number;
  action: string;
  details: string;
  createdAt: string;
}

interface SplitNestDb {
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

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'splitnest-ledger.json');
const SESSIONS_PATH = path.join(DATA_DIR, 'sessions.json');
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  return keyBuf.length === derived.length && crypto.timingSafeEqual(keyBuf, derived);
}

/**
 * Clean production database initialization: zero seeded users, groups, expenses, or fake balances.
 * Only static household expense categories are pre-populated.
 */
function createCleanDatabase(): SplitNestDb {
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

function loadDb(): SplitNestDb {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const clean = createCleanDatabase();
    fs.writeFileSync(DB_PATH, JSON.stringify(clean, null, 2), 'utf8');
    return clean;
  }
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  const parsed = JSON.parse(raw) as Partial<SplitNestDb>;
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

function saveDb(db: SplitNestDb): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function nextId(db: SplitNestDb, key: string): number {
  const id = db.counters[key] || 1;
  db.counters[key] = id + 1;
  return id;
}

function pushNotification(
  db: SplitNestDb,
  userId: number,
  groupId: number | null,
  title: string,
  message: string,
  notificationType: string,
  targetTab: string
) {
  db.notifications.push({
    id: nextId(db, 'notifications'),
    userId,
    groupId,
    title,
    message,
    notificationType,
    targetTab,
    read: false,
    createdAt: new Date().toISOString(),
  });
}

interface StoredSession {
  tokenHash: string;
  userId: number;
  expiresAt: string;
}

function loadSessions(): StoredSession[] {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(SESSIONS_PATH)) return [];
  try {
    const raw = fs.readFileSync(SESSIONS_PATH, 'utf8');
    const now = Date.now();
    return (JSON.parse(raw) as StoredSession[]).filter(
      (s) => s.tokenHash && s.userId && new Date(s.expiresAt).getTime() > now
    );
  } catch {
    return [];
  }
}

function saveSessions(list: StoredSession[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${SESSIONS_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmp, SESSIONS_PATH);
}

function createSession(userId: number): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const list = loadSessions();
  list.push({ tokenHash: sha256Hex(rawToken), userId, expiresAt });
  saveSessions(list);
  return rawToken;
}

function revokeSession(rawToken: string): void {
  if (!rawToken) return;
  const hash = sha256Hex(rawToken);
  const list = loadSessions().filter((s) => s.tokenHash !== hash);
  saveSessions(list);
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const maxAgeSec = 14 * 24 * 60 * 60;
  const https = isHttpsRequest(req);
  const parts = [
    `splitnest_session=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    'splitnest_session=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getAppBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // fall back to request host
    }
  }
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost) ? rawHost : 'localhost:3000';
  return `${proto}://${safeHost}`;
}

interface AuthedRequest extends Request {
  authUser?: DbUser;
  authToken?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const bearerToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const cookies = parseCookies(req);
  const cookieToken = cookies.splitnest_session || '';
  const token = bearerToken || cookieToken;
  const usedCookieOnly = !bearerToken && !!cookieToken;

  if (usedCookieOnly && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    const customHdr = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const expectedHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    let originMatches = false;
    if (origin && expectedHost) {
      try {
        originMatches = new URL(origin).host === expectedHost;
      } catch {
        originMatches = false;
      }
    }
    if (customHdr !== 'SplitNest' && !originMatches) {
      res.status(403).json({ error: 'Cross-site state change blocked.' });
      return;
    }
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const tokenHash = sha256Hex(token);
  const session = loadSessions().find((s) => s.tokenHash === tokenHash);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const db = loadDb();
  const user = db.users.find((u) => u.id === session.userId && u.active);
  if (!user) {
    res.status(401).json({ error: 'Session expired.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

function computeSplits(
  amount: number,
  splitType: SplitType,
  activeMemberIds: number[],
  customAmounts?: Record<string, number>,
  percentages?: Record<string, number>,
  excludedUserIds?: number[]
): Array<{ userId: number; shareAmount: number; sharePercentage: number | null; excluded: boolean }> {
  const totalPaise = toPaise(amount);
  if (totalPaise <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }
  if (activeMemberIds.length === 0) {
    throw new Error('At least one active roommate is required.');
  }

  if (splitType === 'EQUAL') {
    const base = Math.floor(totalPaise / activeMemberIds.length);
    let rem = totalPaise - base * activeMemberIds.length;
    return activeMemberIds.map((uid) => {
      const share = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      return { userId: uid, shareAmount: fromPaise(share), sharePercentage: null, excluded: false };
    });
  }

  if (splitType === 'EXCLUDED') {
    const excludedSet = new Set(excludedUserIds || []);
    const participating = activeMemberIds.filter((uid) => !excludedSet.has(uid));
    if (participating.length === 0) {
      throw new Error('Cannot exclude all roommates from an expense.');
    }
    const base = Math.floor(totalPaise / participating.length);
    let rem = totalPaise - base * participating.length;
    return activeMemberIds.map((uid) => {
      if (excludedSet.has(uid)) {
        return { userId: uid, shareAmount: 0, sharePercentage: null, excluded: true };
      }
      const share = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      return { userId: uid, shareAmount: fromPaise(share), sharePercentage: null, excluded: false };
    });
  }

  if (splitType === 'CUSTOM') {
    let sumPaise = 0;
    const rows = activeMemberIds.map((uid) => {
      const amt = Number(customAmounts?.[String(uid)] ?? 0);
      if (amt < 0) throw new Error('Custom share amount cannot be negative.');
      const p = toPaise(amt);
      sumPaise += p;
      return { userId: uid, shareAmount: fromPaise(p), sharePercentage: null, excluded: p === 0 };
    });
    if (sumPaise !== totalPaise) {
      throw new Error(
        `Custom split sum (₹${fromPaise(sumPaise).toFixed(2)}) must equal expense total (₹${fromPaise(totalPaise).toFixed(2)}).`
      );
    }
    return rows;
  }

  if (splitType === 'PERCENTAGE') {
    let pctSum = 0;
    const pctList = activeMemberIds.map((uid) => {
      const pct = round2(Number(percentages?.[String(uid)] ?? 0));
      if (pct < 0) throw new Error('Percentage cannot be negative.');
      pctSum = round2(pctSum + pct);
      return { uid, pct };
    });
    if (Math.abs(pctSum - 100) > 0.01) {
      throw new Error(`Percentages must sum to 100%. Current total: ${pctSum.toFixed(2)}%.`);
    }
    let allocatedPaise = 0;
    return pctList.map((item, idx) => {
      let sharePaise: number;
      if (idx === pctList.length - 1) {
        sharePaise = totalPaise - allocatedPaise;
      } else {
        sharePaise = Math.round((totalPaise * item.pct) / 100);
        allocatedPaise += sharePaise;
      }
      return {
        userId: item.uid,
        shareAmount: fromPaise(sharePaise),
        sharePercentage: item.pct,
        excluded: item.pct === 0,
      };
    });
  }

  throw new Error('Unsupported split type.');
}

function buildWorkspace(db: SplitNestDb, user: DbUser, monthParam?: string) {
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const groupMap = new Map(db.groups.map((g) => [g.id, g]));
  const catMap = new Map(db.categories.map((c) => [c.id, c]));

  const activeMembership = db.groupMembers
    .filter((gm) => gm.userId === user.id && gm.active)
    .sort((a, b) => b.id - a.id)[0];

  const group = activeMembership ? groupMap.get(activeMembership.groupId) || null : null;

  const pendingInvitations = db.invitations
    .filter((inv) => inv.invitedEmail.toLowerCase() === user.email.toLowerCase() && inv.status === 'PENDING')
    .map((inv) => {
      const g = groupMap.get(inv.groupId);
      const inviter = userMap.get(inv.invitedByUserId);
      return {
        id: inv.id,
        groupId: inv.groupId,
        groupName: g?.groupName || 'Room',
        addressLabel: g?.addressLabel || '',
        inviteCode: g?.inviteCode || '',
        invitedByName: inviter?.fullName || 'Room Admin',
        invitedEmail: inv.invitedEmail,
        invitedName: inv.invitedName,
        status: inv.status,
        createdAt: inv.createdAt,
      };
    });

  const userNotifications = db.notifications
    .filter((n) => n.userId === user.id)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 50);

  const userProfile = {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phoneNumber: user.phoneNumber,
    upiId: user.upiId,
    accountRole: user.accountRole,
    qrCodeDataUrl: user.qrCodeDataUrl,
    tourCompleted: user.tourCompleted,
    emailVerified: user.emailVerified ?? true,
    createdAt: user.createdAt,
  };

  if (!group) {
    return {
      user: userProfile,
      group: null,
      myRole: null,
      pendingInvitations,
      groupInvitations: [],
      members: [],
      categories: db.categories,
      expenses: [],
      contributions: [],
      settlements: [],
      notifications: userNotifications,
      auditLogs: [],
      dashboard: null,
    };
  }

  const groupMembers = db.groupMembers.filter((gm) => gm.groupId === group.id);
  const groupInvitations = db.invitations
    .filter((inv) => inv.groupId === group.id)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map((inv) => {
      const inviter = userMap.get(inv.invitedByUserId);
      return {
        id: inv.id,
        groupId: inv.groupId,
        groupName: group.groupName,
        addressLabel: group.addressLabel,
        inviteCode: group.inviteCode,
        invitedByName: inviter?.fullName || 'Room Admin',
        invitedEmail: inv.invitedEmail,
        invitedName: inv.invitedName,
        status: inv.status,
        createdAt: inv.createdAt,
      };
    });

  const groupExpenses = db.expenses
    .filter((e) => e.groupId === group.id && !e.deleted)
    .sort((a, b) => (a.expenseDate < b.expenseDate ? 1 : a.expenseDate > b.expenseDate ? -1 : b.id - a.id));

  const groupExpIds = new Set(groupExpenses.map((e) => e.id));
  const groupSplits = db.expenseSplits.filter((sp) => groupExpIds.has(sp.expenseId));
  const groupContribs = db.contributions
    .filter((c) => c.groupId === group.id)
    .sort((a, b) => (a.contributionDate < b.contributionDate ? 1 : a.contributionDate > b.contributionDate ? -1 : b.id - a.id));

  const groupSettlements = db.settlements
    .filter((s) => s.groupId === group.id)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  // Balance Calculation across all non-deleted group expenses using integer paise
  const paidPaise = new Map<number, number>();
  const sharePaise = new Map<number, number>();
  const contribPaise = new Map<number, number>();
  const settledOutPaise = new Map<number, number>();
  const settledInPaise = new Map<number, number>();

  for (const e of groupExpenses) {
    paidPaise.set(e.paidByUserId, (paidPaise.get(e.paidByUserId) || 0) + toPaise(e.amount));
  }
  for (const sp of groupSplits) {
    if (!sp.excluded) {
      sharePaise.set(sp.userId, (sharePaise.get(sp.userId) || 0) + toPaise(sp.shareAmount));
    }
  }
  for (const c of groupContribs) {
    contribPaise.set(c.userId, (contribPaise.get(c.userId) || 0) + toPaise(c.amount));
  }
  for (const s of groupSettlements) {
    if (s.status === 'CONFIRMED') {
      settledOutPaise.set(s.payerUserId, (settledOutPaise.get(s.payerUserId) || 0) + toPaise(s.amount));
      settledInPaise.set(s.receiverUserId, (settledInPaise.get(s.receiverUserId) || 0) + toPaise(s.amount));
    }
  }

  const membersView = groupMembers.map((gm) => {
    const u = userMap.get(gm.userId)!;
    return {
      id: gm.id,
      groupId: gm.groupId,
      userId: gm.userId,
      fullName: u.fullName,
      email: u.email,
      upiId: u.upiId,
      qrCodeDataUrl: u.qrCodeDataUrl,
      role: gm.role,
      active: gm.active,
      joinedAt: gm.joinedAt,
      leftAt: gm.leftAt,
      totalContributed: fromPaise(contribPaise.get(gm.userId) || 0),
      totalPaid: fromPaise(paidPaise.get(gm.userId) || 0),
    };
  });

  const memberBalances = groupMembers.map((gm) => {
    const u = userMap.get(gm.userId)!;
    const paid = paidPaise.get(u.id) || 0;
    const share = sharePaise.get(u.id) || 0;
    const contrib = contribPaise.get(u.id) || 0;
    const outS = settledOutPaise.get(u.id) || 0;
    const inS = settledInPaise.get(u.id) || 0;
    const net = paid + outS - share - inS;
    return {
      userId: u.id,
      fullName: u.fullName,
      upiId: u.upiId,
      qrCodeDataUrl: u.qrCodeDataUrl,
      active: gm.active,
      totalPaid: fromPaise(paid),
      totalShare: fromPaise(share),
      totalContributed: fromPaise(contrib),
      netBalance: fromPaise(net),
      _netPaise: net,
    };
  });

  // Greedy Min-Cash-Flow Settlement Optimizer attaching Receiver's QR Code
  const creditors = memberBalances
    .filter((b) => b._netPaise >= 1)
    .map((b) => ({ ...b, rem: b._netPaise }))
    .sort((a, b) => b.rem - a.rem);
  const debtors = memberBalances
    .filter((b) => b._netPaise <= -1)
    .map((b) => ({ ...b, rem: Math.abs(b._netPaise) }))
    .sort((a, b) => b.rem - a.rem);

  const settlementSuggestions: Array<{
    payerUserId: number;
    payerName: string;
    receiverUserId: number;
    receiverName: string;
    receiverUpiId: string;
    receiverQrCodeDataUrl: string | null;
    amount: number;
  }> = [];

  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const cred = creditors[ci];
    const debt = debtors[di];
    const transfer = Math.min(cred.rem, debt.rem);
    if (transfer > 0) {
      settlementSuggestions.push({
        payerUserId: debt.userId,
        payerName: debt.fullName,
        receiverUserId: cred.userId,
        receiverName: cred.fullName,
        receiverUpiId: cred.upiId,
        receiverQrCodeDataUrl: cred.qrCodeDataUrl,
        amount: fromPaise(transfer),
      });
    }
    cred.rem -= transfer;
    debt.rem -= transfer;
    if (cred.rem === 0) ci++;
    if (debt.rem === 0) di++;
  }

  const myPayables = settlementSuggestions.filter((s) => s.payerUserId === user.id);
  const myReceivables = settlementSuggestions.filter((s) => s.receiverUserId === user.id);
  const myPendingToPayTotal = fromPaise(myPayables.reduce((acc, s) => acc + toPaise(s.amount), 0));
  const myPendingToReceiveTotal = fromPaise(myReceivables.reduce((acc, s) => acc + toPaise(s.amount), 0));

  const targetMonth = monthParam || new Date().toISOString().slice(0, 7);
  const monthExpenses = groupExpenses.filter((e) => e.expenseDate.startsWith(targetMonth));
  const totalMonthlyExpenses = fromPaise(monthExpenses.reduce((acc, e) => acc + toPaise(e.amount), 0));
  const totalGroceryExpenses = fromPaise(
    monthExpenses
      .filter((e) => catMap.get(e.categoryId)?.isGroceryCategory)
      .reduce((acc, e) => acc + toPaise(e.amount), 0)
  );
  const totalMonthlyContributions = fromPaise(
    groupContribs
      .filter((c) => c.contributionMonth === targetMonth)
      .reduce((acc, c) => acc + toPaise(c.amount), 0)
  );
  const totalOutstandingBalances = fromPaise(
    memberBalances.filter((b) => b._netPaise > 0).reduce((acc, b) => acc + b._netPaise, 0)
  );
  const pendingVerificationsCount = groupExpenses.filter(
    (e) => e.verificationStatus !== 'VERIFIED'
  ).length;

  const catTotalsMap = new Map<string, { amount: number; isGrocery: boolean }>();
  for (const e of monthExpenses) {
    const cat = catMap.get(e.categoryId);
    const name = cat?.name || 'Other';
    const prev = catTotalsMap.get(name) || { amount: 0, isGrocery: !!cat?.isGroceryCategory };
    catTotalsMap.set(name, { amount: round2(prev.amount + e.amount), isGrocery: prev.isGrocery });
  }

  const trendMap = new Map<string, { expenses: number; contributions: number }>();
  for (const e of groupExpenses) {
    const m = e.expenseDate.slice(0, 7);
    const prev = trendMap.get(m) || { expenses: 0, contributions: 0 };
    trendMap.set(m, { expenses: round2(prev.expenses + e.amount), contributions: prev.contributions });
  }
  for (const c of groupContribs) {
    const prev = trendMap.get(c.contributionMonth) || { expenses: 0, contributions: 0 };
    trendMap.set(c.contributionMonth, { expenses: prev.expenses, contributions: round2(prev.contributions + c.amount) });
  }

  const expensesView = groupExpenses.map((e) => {
    const cat = catMap.get(e.categoryId);
    const payer = userMap.get(e.paidByUserId);
    const verifier = e.verifiedByUserId ? userMap.get(e.verifiedByUserId) : null;
    const spRows = groupSplits
      .filter((s) => s.expenseId === e.id)
      .map((s) => ({
        userId: s.userId,
        userName: userMap.get(s.userId)?.fullName || 'Roommate',
        shareAmount: s.shareAmount,
        sharePercentage: s.sharePercentage,
        excluded: s.excluded,
      }));
    return {
      id: e.id,
      groupId: e.groupId,
      title: e.title,
      amount: e.amount,
      categoryId: e.categoryId,
      categoryName: cat?.name || 'Other',
      isGroceryCategory: !!cat?.isGroceryCategory,
      expenseDate: e.expenseDate,
      paidByUserId: e.paidByUserId,
      paidByName: payer?.fullName || 'Roommate',
      paidByUpiId: payer?.upiId || '',
      paidByQrCodeDataUrl: payer?.qrCodeDataUrl || null,
      splitType: e.splitType,
      verificationStatus: e.verificationStatus,
      verifiedByName: verifier?.fullName || null,
      verifiedAt: e.verifiedAt,
      verificationNote: e.verificationNote,
      description: e.description,
      receiptDataUrl: e.receiptDataUrl,
      createdAt: e.createdAt,
      splits: spRows,
    };
  });

  const contributionsView = groupContribs.map((c) => ({
    ...c,
    userName: userMap.get(c.userId)?.fullName || 'Roommate',
  }));

  const settlementsView = groupSettlements.map((s) => {
    const recv = userMap.get(s.receiverUserId);
    return {
      id: s.id,
      groupId: s.groupId,
      payerUserId: s.payerUserId,
      payerName: userMap.get(s.payerUserId)?.fullName || 'Roommate',
      receiverUserId: s.receiverUserId,
      receiverName: recv?.fullName || 'Roommate',
      receiverQrCodeDataUrl: recv?.qrCodeDataUrl || null,
      amount: s.amount,
      status: s.status,
      settlementMonth: s.settlementMonth,
      paymentMethod: s.paymentMethod,
      referenceNote: s.referenceNote,
      markedPaidAt: s.markedPaidAt,
      confirmedAt: s.confirmedAt,
      createdAt: s.createdAt,
    };
  });

  const auditLogsView = db.auditLogs
    .filter((a) => a.groupId === group.id || a.groupId === null)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 50)
    .map((a) => ({
      ...a,
      actorName: userMap.get(a.actorUserId)?.fullName || 'System',
    }));

  return {
    user: userProfile,
    group,
    myRole: activeMembership?.role || null,
    pendingInvitations,
    groupInvitations,
    members: membersView,
    categories: db.categories,
    expenses: expensesView,
    contributions: contributionsView,
    settlements: settlementsView,
    notifications: userNotifications,
    auditLogs: auditLogsView,
    dashboard: {
      month: targetMonth,
      totalMonthlyExpenses,
      totalGroceryExpenses,
      totalMonthlyContributions,
      totalOutstandingBalances,
      pendingVerificationsCount,
      myPendingToPayTotal,
      myPendingToReceiveTotal,
      memberBalances: memberBalances.map(({ _netPaise, ...rest }) => rest),
      settlementSuggestions,
      myPayables,
      myReceivables,
      categoryTotals: Array.from(catTotalsMap.entries()).map(([name, v]) => ({
        name,
        amount: v.amount,
        isGrocery: v.isGrocery,
      })),
      monthlyTrend: Array.from(trendMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, v]) => ({ month, expenses: v.expenses, contributions: v.contributions })),
    },
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  loadDb();

  // Registration with Email Activation workflow (ROOM_ADMIN or ROOM_MEMBER)
  app.post('/api/auth/register', async (req, res) => {
    try {
      const { fullName, email, phoneNumber, upiId, password, accountRole, qrCodeDataUrl } = req.body;
      const normEmail = String(email || '').trim().toLowerCase();
      if (!fullName?.trim() || !EMAIL_REGEX.test(normEmail) || !password || String(password).length < 6) {
        res.status(400).json({ error: 'Full name, valid email address, and password (6+ chars) are required.' });
        return;
      }
      const role: AccountRole = accountRole === 'ROOM_ADMIN' ? 'ROOM_ADMIN' : 'ROOM_MEMBER';
      const db = loadDb();
      if (db.users.some((u) => u.email.toLowerCase() === normEmail)) {
        res.status(400).json({ error: 'An account with this email already exists.' });
        return;
      }

      const rawActivationToken = crypto.randomBytes(32).toString('hex');
      const activationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const id = nextId(db, 'users');
      const newUser: DbUser = {
        id,
        fullName: fullName.trim(),
        email: normEmail,
        phoneNumber: phoneNumber?.trim() || '',
        upiId: upiId?.trim() || '',
        accountRole: role,
        qrCodeDataUrl: qrCodeDataUrl || null,
        tourCompleted: false,
        emailVerified: false,
        activationTokenHash: sha256Hex(rawActivationToken),
        activationExpiresAt,
        resetTokenHash: null,
        resetExpiresAt: null,
        passwordHash: hashPassword(String(password)),
        active: true,
        createdAt: new Date().toISOString(),
      };
      db.users.push(newUser);

      // Deliver notifications for any pending invitations sent to this email
      const matchingInvites = db.invitations.filter(
        (inv) => inv.invitedEmail.toLowerCase() === normEmail && inv.status === 'PENDING'
      );
      for (const inv of matchingInvites) {
        const g = db.groups.find((gr) => gr.id === inv.groupId);
        pushNotification(
          db,
          id,
          inv.groupId,
          'Room Invitation Received',
          `You have been invited to join "${g?.groupName || 'a shared room'}" (Code: ${g?.inviteCode || ''}).`,
          'INVITATION',
          'dashboard'
        );
      }

      if (!newUser.qrCodeDataUrl) {
        pushNotification(
          db,
          id,
          null,
          'Upload Your Payment QR Code',
          'Upload your UPI/payment QR code in Profile so roommates can pay you quickly when you buy groceries or household items.',
          'QR_REMINDER',
          'profile'
        );
      }

      db.auditLogs.push({
        id: nextId(db, 'auditLogs'),
        groupId: null,
        actorUserId: id,
        entityType: 'USER',
        entityId: id,
        action: 'REGISTER',
        details: `Registered ${role === 'ROOM_ADMIN' ? 'Room Admin' : 'Room Member'} account ${normEmail} (awaiting email activation)`,
        createdAt: new Date().toISOString(),
      });
      saveDb(db);

      const activationUrl = `${getAppBaseUrl(req)}/?activate=${encodeURIComponent(rawActivationToken)}`;
      const emailResult = await sendActivationEmail({
        to: normEmail,
        fullName: newUser.fullName,
        accountRole: role,
        activationUrl,
      });

      res.status(201).json({
        requiresActivation: true,
        email: normEmail,
        emailSent: emailResult.sent,
        emailConfigured: emailResult.configured,
        missingSecrets: emailResult.configured ? [] : getMissingEmailSecrets(),
        reason: emailResult.reason || null,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Resend Account Activation Email
  app.post('/api/auth/resend-activation', async (req, res) => {
    const normEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(normEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.email.toLowerCase() === normEmail && u.active);
    if (!user) {
      res.json({
        emailSent: true,
        emailConfigured: isEmailConfigured(),
        missingSecrets: isEmailConfigured() ? [] : getMissingEmailSecrets(),
      });
      return;
    }
    if (user.emailVerified) {
      res.status(400).json({ error: 'This account is already activated. You can sign in now.' });
      return;
    }

    const rawActivationToken = crypto.randomBytes(32).toString('hex');
    user.activationTokenHash = sha256Hex(rawActivationToken);
    user.activationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    saveDb(db);

    const activationUrl = `${getAppBaseUrl(req)}/?activate=${encodeURIComponent(rawActivationToken)}`;
    const emailResult = await sendActivationEmail({
      to: user.email,
      fullName: user.fullName,
      accountRole: user.accountRole,
      activationUrl,
    });

    res.json({
      emailSent: emailResult.sent,
      emailConfigured: emailResult.configured,
      missingSecrets: emailResult.configured ? [] : getMissingEmailSecrets(),
      reason: emailResult.reason || null,
    });
  });

  // Activate Account via Email Token
  app.post('/api/auth/activate', (req, res) => {
    const rawToken = String(req.body?.token || '').trim();
    if (!rawToken) {
      res.status(400).json({ error: 'Activation token is missing.' });
      return;
    }
    const tokenHash = sha256Hex(rawToken);
    const db = loadDb();
    const user = db.users.find((u) => u.active && u.activationTokenHash === tokenHash);
    if (!user) {
      res.status(400).json({ error: 'This activation link is invalid or has already been used.' });
      return;
    }
    if (!user.activationExpiresAt || new Date(user.activationExpiresAt).getTime() < Date.now()) {
      res.status(400).json({ error: 'This activation link has expired. Please request a new activation email.' });
      return;
    }

    user.emailVerified = true;
    user.activationTokenHash = null;
    user.activationExpiresAt = null;
    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: null,
      actorUserId: user.id,
      entityType: 'USER',
      entityId: user.id,
      action: 'ACTIVATE_ACCOUNT',
      details: `Email verified and activated for ${user.email}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    const sessionToken = createSession(user.id);
    setSessionCookie(req, res, sessionToken);

    void sendWelcomeVerifiedEmail({
      to: user.email,
      fullName: user.fullName,
      accountRole: user.accountRole,
      appUrl: getAppBaseUrl(req),
    });

    res.json({ token: sessionToken, workspace: buildWorkspace(db, user) });
  });

  // Forgot Password -> Sends Reset Email
  app.post('/api/auth/forgot-password', async (req, res) => {
    const normEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(normEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.email.toLowerCase() === normEmail && u.active);
    if (!user) {
      res.json({
        ok: true,
        emailConfigured: isEmailConfigured(),
        missingSecrets: isEmailConfigured() ? [] : getMissingEmailSecrets(),
      });
      return;
    }

    const rawResetToken = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = sha256Hex(rawResetToken);
    user.resetExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    saveDb(db);

    const resetUrl = `${getAppBaseUrl(req)}/?reset=${encodeURIComponent(rawResetToken)}`;
    const emailResult = await sendPasswordResetEmail({
      to: user.email,
      fullName: user.fullName,
      resetUrl,
    });

    res.json({
      ok: true,
      emailSent: emailResult.sent,
      emailConfigured: emailResult.configured,
      missingSecrets: emailResult.configured ? [] : getMissingEmailSecrets(),
      reason: emailResult.reason || null,
    });
  });

  // Reset Password via Email Token
  app.post('/api/auth/reset-password', (req, res) => {
    const rawToken = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!rawToken || newPassword.length < 6) {
      res.status(400).json({ error: 'Valid reset token and password (6+ characters) are required.' });
      return;
    }
    const tokenHash = sha256Hex(rawToken);
    const db = loadDb();
    const user = db.users.find((u) => u.active && u.resetTokenHash === tokenHash);
    if (!user || !user.resetExpiresAt || new Date(user.resetExpiresAt).getTime() < Date.now()) {
      res.status(400).json({ error: 'Password reset link is invalid or has expired.' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    user.emailVerified = true;
    user.resetTokenHash = null;
    user.resetExpiresAt = null;
    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: null,
      actorUserId: user.id,
      entityType: 'USER',
      entityId: user.id,
      action: 'RESET_PASSWORD',
      details: `Password updated via email reset for ${user.email}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    const sessionToken = createSession(user.id);
    setSessionCookie(req, res, sessionToken);
    res.json({ token: sessionToken, workspace: buildWorkspace(db, user) });
  });

  // Login with Role & Email Verification checks
  app.post('/api/auth/login', (req, res) => {
    const { email, password, accountRole } = req.body;
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.email.toLowerCase() === String(email).trim().toLowerCase() && u.active);
    if (!user || !verifyPassword(String(password), user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (accountRole && user.accountRole !== accountRole) {
      const registeredLabel = user.accountRole === 'ROOM_ADMIN' ? 'Room Admin' : 'Room Member';
      res.status(403).json({
        error: `This account is registered as ${registeredLabel}. Please switch the role selector to ${registeredLabel} to sign in.`,
      });
      return;
    }
    if (user.emailVerified === false) {
      res.status(403).json({
        error: 'Please activate your account via the verification link sent to your email before signing in.',
        code: 'EMAIL_NOT_VERIFIED',
        email: user.email,
      });
      return;
    }
    const token = createSession(user.id);
    setSessionCookie(req, res, token);
    res.json({ token, workspace: buildWorkspace(db, user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const header = req.headers.authorization || '';
    const bearerToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const cookieToken = parseCookies(req).splitnest_session || '';
    revokeSession(bearerToken);
    revokeSession(cookieToken);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    res.json(buildWorkspace(db, req.authUser!, month));
  });

  // Profile & QR Code Upload
  app.put('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const { fullName, phoneNumber, upiId, qrCodeDataUrl } = req.body;
    if (!fullName?.trim()) {
      res.status(400).json({ error: 'Full name cannot be empty.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    user.fullName = fullName.trim();
    user.phoneNumber = phoneNumber?.trim() || '';
    user.upiId = upiId?.trim() || '';
    if (qrCodeDataUrl !== undefined) {
      user.qrCodeDataUrl = qrCodeDataUrl;
    }
    saveDb(db);
    res.json(buildWorkspace(db, user));
  });

  app.put('/api/profile/qr', requireAuth, (req: AuthedRequest, res) => {
    const { qrCodeDataUrl, upiId } = req.body;
    if (!qrCodeDataUrl) {
      res.status(400).json({ error: 'Please select a QR code image to upload.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    user.qrCodeDataUrl = qrCodeDataUrl;
    if (upiId !== undefined) user.upiId = String(upiId).trim();
    saveDb(db);
    res.json(buildWorkspace(db, user));
  });

  app.put('/api/profile/password', requireAuth, (req: AuthedRequest, res) => {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || String(newPassword).length < 6) {
      res.status(400).json({ error: 'Current password and new password (6+ chars) are required.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    if (!verifyPassword(String(currentPassword), user.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    user.passwordHash = hashPassword(String(newPassword));
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/profile/complete-tour', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    user.tourCompleted = true;
    saveDb(db);
    res.json(buildWorkspace(db, user));
  });

  // Notifications
  app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const nid = Number(req.params.id);
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const notif = db.notifications.find((n) => n.id === nid && n.userId === user.id);
    if (notif) {
      notif.read = true;
      saveDb(db);
    }
    res.json(buildWorkspace(db, user));
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    for (const n of db.notifications) {
      if (n.userId === user.id) n.read = true;
    }
    saveDb(db);
    res.json(buildWorkspace(db, user));
  });

  // Room Creation (Room Admin only)
  app.post('/api/groups', requireAuth, (req: AuthedRequest, res) => {
    const { groupName, addressLabel, monthlyBudgetTarget } = req.body;
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    if (user.accountRole !== 'ROOM_ADMIN') {
      res.status(403).json({ error: 'Only a Room Admin account can create a new room.' });
      return;
    }
    if (!groupName?.trim()) {
      res.status(400).json({ error: 'Room or flat name is required.' });
      return;
    }
    for (const gm of db.groupMembers) {
      if (gm.userId === user.id && gm.active) {
        gm.active = false;
        gm.leftAt = new Date().toISOString();
      }
    }

    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    do {
      code = Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    } while (db.groups.some((g) => g.inviteCode === code));

    const groupId = nextId(db, 'groups');
    db.groups.push({
      id: groupId,
      groupName: groupName.trim(),
      addressLabel: addressLabel?.trim() || '',
      inviteCode: code,
      monthlyBudgetTarget: round2(Number(monthlyBudgetTarget || 25000)),
      currencyCode: 'INR',
      createdByUserId: user.id,
      createdAt: new Date().toISOString(),
    });
    db.groupMembers.push({
      id: nextId(db, 'groupMembers'),
      groupId,
      userId: user.id,
      role: 'GROUP_ADMIN',
      active: true,
      joinedAt: new Date().toISOString(),
      leftAt: null,
    });
    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId,
      actorUserId: user.id,
      entityType: 'GROUP',
      entityId: groupId,
      action: 'CREATE_GROUP',
      details: `Room Admin ${user.fullName} created "${groupName.trim()}" (${code})`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json(buildWorkspace(db, user));
  });

  // Room Admin sends invitation to a member's email (with professional email notification)
  app.post('/api/groups/invitations', requireAuth, async (req: AuthedRequest, res) => {
    const { invitedEmail, invitedName } = req.body;
    const normEmail = String(invitedEmail || '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(normEmail)) {
      res.status(400).json({ error: 'A valid member email address is required.' });
      return;
    }
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    if (!actorGm || actorGm.role !== 'GROUP_ADMIN') {
      res.status(403).json({ error: 'Only Room Admins can send member invitations.' });
      return;
    }
    const group = db.groups.find((g) => g.id === actorGm.groupId)!;

    const alreadyActive = db.groupMembers.some((gm) => {
      if (gm.groupId !== group.id || !gm.active) return false;
      const u = db.users.find((usr) => usr.id === gm.userId);
      return u?.email.toLowerCase() === normEmail;
    });
    if (alreadyActive) {
      res.status(400).json({ error: `${normEmail} is already an active member of this room.` });
      return;
    }

    const duplicatePending = db.invitations.find(
      (inv) => inv.groupId === group.id && inv.invitedEmail.toLowerCase() === normEmail && inv.status === 'PENDING'
    );
    if (duplicatePending) {
      res.status(400).json({ error: `A pending invitation already exists for ${normEmail}.` });
      return;
    }

    const invId = nextId(db, 'invitations');
    const cleanInvitedName = invitedName?.trim() || normEmail.split('@')[0];
    db.invitations.push({
      id: invId,
      groupId: group.id,
      invitedByUserId: actor.id,
      invitedEmail: normEmail,
      invitedName: cleanInvitedName,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
      respondedAt: null,
    });

    const targetUser = db.users.find((u) => u.email.toLowerCase() === normEmail);
    if (targetUser) {
      pushNotification(
        db,
        targetUser.id,
        group.id,
        'New Room Invitation',
        `${actor.fullName} invited you to join "${group.groupName}". Accept the invitation to access the shared dashboard.`,
        'INVITATION',
        'dashboard'
      );
    }

    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: group.id,
      actorUserId: actor.id,
      entityType: 'INVITATION',
      entityId: invId,
      action: 'SEND_INVITATION',
      details: `Sent room invitation to ${normEmail}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    const joinUrl = `${getAppBaseUrl(req)}/?invite=${encodeURIComponent(group.inviteCode)}`;
    const emailDelivery = await sendRoomInvitationEmail({
      to: normEmail,
      invitedName: cleanInvitedName,
      inviterName: actor.fullName,
      groupName: group.groupName,
      addressLabel: group.addressLabel,
      inviteCode: group.inviteCode,
      joinUrl,
    });

    res.json({ ...buildWorkspace(db, actor), emailDelivery });
  });

  app.post('/api/groups/invitations/:id/resend', requireAuth, async (req: AuthedRequest, res) => {
    const invId = Number(req.params.id);
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    if (!actorGm || actorGm.role !== 'GROUP_ADMIN') {
      res.status(403).json({ error: 'Only Room Admins can resend invitations.' });
      return;
    }
    const group = db.groups.find((g) => g.id === actorGm.groupId)!;
    const inv = db.invitations.find((i) => i.id === invId && i.groupId === group.id && i.status === 'PENDING');
    if (!inv) {
      res.status(404).json({ error: 'Pending invitation not found.' });
      return;
    }

    const joinUrl = `${getAppBaseUrl(req)}/?invite=${encodeURIComponent(group.inviteCode)}`;
    const emailDelivery = await sendRoomInvitationEmail({
      to: inv.invitedEmail,
      invitedName: inv.invitedName,
      inviterName: actor.fullName,
      groupName: group.groupName,
      addressLabel: group.addressLabel,
      inviteCode: group.inviteCode,
      joinUrl,
    });

    res.json({ ...buildWorkspace(db, actor), emailDelivery });
  });

  app.post('/api/groups/invitations/:id/accept', requireAuth, (req: AuthedRequest, res) => {
    const invId = Number(req.params.id);
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const inv = db.invitations.find(
      (i) => i.id === invId && i.invitedEmail.toLowerCase() === user.email.toLowerCase() && i.status === 'PENDING'
    );
    if (!inv) {
      res.status(404).json({ error: 'Pending invitation not found for your account.' });
      return;
    }
    const group = db.groups.find((g) => g.id === inv.groupId);
    if (!group) {
      res.status(404).json({ error: 'Room no longer exists.' });
      return;
    }

    for (const gm of db.groupMembers) {
      if (gm.userId === user.id && gm.groupId !== group.id && gm.active) {
        gm.active = false;
        gm.leftAt = new Date().toISOString();
      }
    }

    const existing = db.groupMembers.find((gm) => gm.groupId === group.id && gm.userId === user.id);
    if (existing) {
      existing.active = true;
      existing.leftAt = null;
      existing.joinedAt = new Date().toISOString();
    } else {
      db.groupMembers.push({
        id: nextId(db, 'groupMembers'),
        groupId: group.id,
        userId: user.id,
        role: 'MEMBER',
        active: true,
        joinedAt: new Date().toISOString(),
        leftAt: null,
      });
    }

    inv.status = 'ACCEPTED';
    inv.respondedAt = new Date().toISOString();

    pushNotification(
      db,
      group.createdByUserId,
      group.id,
      'Member Joined Room',
      `${user.fullName} accepted your invitation and joined ${group.groupName}.`,
      'MEMBER_JOINED',
      'room'
    );

    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: group.id,
      actorUserId: user.id,
      entityType: 'GROUP_MEMBER',
      entityId: user.id,
      action: 'ACCEPT_INVITATION',
      details: `${user.fullName} accepted invitation and joined ${group.groupName}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json(buildWorkspace(db, user));
  });

  app.post('/api/groups/invitations/:id/revoke', requireAuth, (req: AuthedRequest, res) => {
    const invId = Number(req.params.id);
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    if (!actorGm || actorGm.role !== 'GROUP_ADMIN') {
      res.status(403).json({ error: 'Only Room Admins can revoke invitations.' });
      return;
    }
    const inv = db.invitations.find((i) => i.id === invId && i.groupId === actorGm.groupId);
    if (inv && inv.status === 'PENDING') {
      inv.status = 'REVOKED';
      inv.respondedAt = new Date().toISOString();
      saveDb(db);
    }
    res.json(buildWorkspace(db, actor));
  });

  app.post('/api/groups/join', requireAuth, (req: AuthedRequest, res) => {
    const { inviteCode } = req.body;
    if (!inviteCode?.trim()) {
      res.status(400).json({ error: 'Invitation code is required.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const targetGroup = db.groups.find((g) => g.inviteCode.toUpperCase() === inviteCode.trim().toUpperCase());
    if (!targetGroup) {
      res.status(404).json({ error: `No room found with invite code "${inviteCode.trim()}".` });
      return;
    }

    for (const gm of db.groupMembers) {
      if (gm.userId === user.id && gm.groupId !== targetGroup.id && gm.active) {
        gm.active = false;
        gm.leftAt = new Date().toISOString();
      }
    }

    const existing = db.groupMembers.find((gm) => gm.groupId === targetGroup.id && gm.userId === user.id);
    if (existing) {
      existing.active = true;
      existing.leftAt = null;
    } else {
      db.groupMembers.push({
        id: nextId(db, 'groupMembers'),
        groupId: targetGroup.id,
        userId: user.id,
        role: 'MEMBER',
        active: true,
        joinedAt: new Date().toISOString(),
        leftAt: null,
      });
    }

    // Mark any pending invite for this email & group accepted
    for (const inv of db.invitations) {
      if (
        inv.groupId === targetGroup.id &&
        inv.invitedEmail.toLowerCase() === user.email.toLowerCase() &&
        inv.status === 'PENDING'
      ) {
        inv.status = 'ACCEPTED';
        inv.respondedAt = new Date().toISOString();
      }
    }

    pushNotification(
      db,
      targetGroup.createdByUserId,
      targetGroup.id,
      'Member Joined via Invite Code',
      `${user.fullName} joined ${targetGroup.groupName}.`,
      'MEMBER_JOINED',
      'room'
    );

    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: targetGroup.id,
      actorUserId: user.id,
      entityType: 'GROUP_MEMBER',
      entityId: user.id,
      action: 'JOIN_GROUP',
      details: `${user.fullName} joined ${targetGroup.groupName} via invite code`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json(buildWorkspace(db, user));
  });

  app.post('/api/groups/members/:userId/remove', requireAuth, (req: AuthedRequest, res) => {
    const targetUserId = Number(req.params.userId);
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    if (!actorGm || actorGm.role !== 'GROUP_ADMIN') {
      res.status(403).json({ error: 'Only Room Admins can remove members.' });
      return;
    }
    if (actor.id === targetUserId) {
      res.status(400).json({ error: 'Room Admin cannot remove themselves.' });
      return;
    }
    const targetGm = db.groupMembers.find((gm) => gm.groupId === actorGm.groupId && gm.userId === targetUserId && gm.active);
    if (!targetGm) {
      res.status(404).json({ error: 'Active member not found.' });
      return;
    }
    targetGm.active = false;
    targetGm.leftAt = new Date().toISOString();
    const targetUser = db.users.find((u) => u.id === targetUserId);
    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: actorGm.groupId,
      actorUserId: actor.id,
      entityType: 'GROUP_MEMBER',
      entityId: targetUserId,
      action: 'REMOVE_MEMBER',
      details: `Deactivated ${targetUser?.fullName || 'member'} (historical expenses preserved)`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json(buildWorkspace(db, actor));
  });

  app.put('/api/groups/settings', requireAuth, (req: AuthedRequest, res) => {
    const { groupName, addressLabel, monthlyBudgetTarget } = req.body;
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    if (!actorGm || actorGm.role !== 'GROUP_ADMIN') {
      res.status(403).json({ error: 'Only Room Admins can update room settings.' });
      return;
    }
    const group = db.groups.find((g) => g.id === actorGm.groupId)!;
    if (groupName?.trim()) group.groupName = groupName.trim();
    if (addressLabel !== undefined) group.addressLabel = String(addressLabel).trim();
    if (monthlyBudgetTarget !== undefined) group.monthlyBudgetTarget = round2(Number(monthlyBudgetTarget));
    saveDb(db);
    res.json(buildWorkspace(db, actor));
  });

  // Expense Creation -> requires payer QR or reminds, notifies all split members & notifies Room Admin to verify shares
  app.post('/api/expenses', requireAuth, (req: AuthedRequest, res) => {
    try {
      const {
        title,
        amount,
        categoryId,
        expenseDate,
        paidByUserId,
        splitType,
        description,
        receiptDataUrl,
        customAmounts,
        percentages,
        excludedUserIds,
      } = req.body;
      const db = loadDb();
      const actor = db.users.find((u) => u.id === req.authUser!.id)!;
      const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
      if (!actorGm) {
        res.status(403).json({ error: 'Create or join a room before adding expenses.' });
        return;
      }
      if (!title?.trim()) {
        res.status(400).json({ error: 'Expense title is required.' });
        return;
      }

      const payer = db.users.find((u) => u.id === Number(paidByUserId));
      if (!payer) {
        res.status(404).json({ error: 'Selected payer not found.' });
        return;
      }

      const activeMemberIds = db.groupMembers
        .filter((gm) => gm.groupId === actorGm.groupId && gm.active)
        .map((gm) => gm.userId);

      const splits = computeSplits(
        Number(amount),
        (splitType || 'EQUAL') as SplitType,
        activeMemberIds,
        customAmounts,
        percentages,
        excludedUserIds
      );

      const expenseId = nextId(db, 'expenses');
      const numericAmount = fromPaise(toPaise(Number(amount)));
      db.expenses.push({
        id: expenseId,
        groupId: actorGm.groupId,
        title: title.trim(),
        amount: numericAmount,
        categoryId: Number(categoryId),
        expenseDate: expenseDate || new Date().toISOString().slice(0, 10),
        paidByUserId: Number(paidByUserId),
        splitType: (splitType || 'EQUAL') as SplitType,
        verificationStatus: 'PENDING_VERIFICATION',
        verifiedByUserId: null,
        verifiedAt: null,
        verificationNote: '',
        description: description?.trim() || '',
        receiptDataUrl: receiptDataUrl || null,
        deleted: false,
        createdAt: new Date().toISOString(),
      });

      for (const sp of splits) {
        db.expenseSplits.push({
          id: nextId(db, 'expenseSplits'),
          expenseId,
          userId: sp.userId,
          shareAmount: sp.shareAmount,
          sharePercentage: sp.sharePercentage,
          excluded: sp.excluded,
        });

        // Person-specific notifications to owing members
        if (!sp.excluded && sp.shareAmount > 0 && sp.userId !== payer.id) {
          pushNotification(
            db,
            sp.userId,
            actorGm.groupId,
            `New Split: ${title.trim()}`,
            `${payer.fullName} paid ₹${numericAmount.toFixed(2)}. Your share is ₹${sp.shareAmount.toFixed(2)} (pending Room Admin verification).`,
            'EXPENSE_SPLIT',
            'settlements'
          );
        }
      }

      // Notify Room Admin(s) for verification
      const admins = db.groupMembers.filter(
        (gm) => gm.groupId === actorGm.groupId && gm.active && gm.role === 'GROUP_ADMIN'
      );
      for (const adminGm of admins) {
        pushNotification(
          db,
          adminGm.userId,
          actorGm.groupId,
          'Share Verification Required',
          `${actor.fullName} added "${title.trim()}" (₹${numericAmount.toFixed(2)}). Please review and verify member shares.`,
          'VERIFY_SHARES',
          'expenses'
        );
      }

      db.auditLogs.push({
        id: nextId(db, 'auditLogs'),
        groupId: actorGm.groupId,
        actorUserId: actor.id,
        entityType: 'EXPENSE',
        entityId: expenseId,
        action: 'CREATE_EXPENSE',
        details: `Added "${title.trim()}" (₹${numericAmount.toFixed(2)}, ${splitType}) paid by ${payer.fullName}`,
        createdAt: new Date().toISOString(),
      });
      saveDb(db);

      const group = db.groups.find((g) => g.id === actorGm.groupId);
      const cat = db.categories.find((c) => c.id === Number(categoryId));
      const appUrl = getAppBaseUrl(req);
      for (const sp of splits) {
        if (!sp.excluded && sp.shareAmount > 0 && sp.userId !== payer.id) {
          const member = db.users.find((u) => u.id === sp.userId);
          if (member && member.emailVerified !== false) {
            void sendExpenseSplitNotificationEmail({
              to: member.email,
              memberName: member.fullName,
              payerName: payer.fullName,
              groupName: group?.groupName || 'Shared Room',
              title: title.trim(),
              categoryName: cat?.name || 'Household',
              totalAmountInr: `₹${numericAmount.toFixed(2)}`,
              memberShareInr: `₹${sp.shareAmount.toFixed(2)}`,
              expenseDate: expenseDate || new Date().toISOString().slice(0, 10),
              statusLabel: 'Pending Verification',
              appUrl,
            });
          }
        }
      }

      res.json(buildWorkspace(db, actor));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Editable member split amounts on an existing expense (resets verification to PENDING_VERIFICATION)
  app.put('/api/expenses/:id/splits', requireAuth, (req: AuthedRequest, res) => {
    try {
      const expenseId = Number(req.params.id);
      const { memberShares } = req.body as { memberShares: Record<string, number> };
      const db = loadDb();
      const actor = db.users.find((u) => u.id === req.authUser!.id)!;
      const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
      const exp = db.expenses.find((e) => e.id === expenseId && !e.deleted);
      if (!actorGm || !exp || exp.groupId !== actorGm.groupId) {
        res.status(404).json({ error: 'Expense not found in your room.' });
        return;
      }

      const existingSplits = db.expenseSplits.filter((sp) => sp.expenseId === expenseId);
      const targetPaise = toPaise(exp.amount);
      let newSumPaise = 0;

      for (const sp of existingSplits) {
        const raw = memberShares?.[String(sp.userId)];
        const val = raw !== undefined ? Number(raw) : sp.shareAmount;
        if (Number.isNaN(val) || val < 0) {
          res.status(400).json({ error: 'Member share amount must be zero or positive.' });
          return;
        }
        newSumPaise += toPaise(val);
      }

      if (newSumPaise !== targetPaise) {
        res.status(400).json({
          error: `Edited member shares (₹${fromPaise(newSumPaise).toFixed(2)}) must equal the expense total (₹${fromPaise(targetPaise).toFixed(2)}).`,
        });
        return;
      }

      for (const sp of existingSplits) {
        const val = memberShares?.[String(sp.userId)];
        if (val !== undefined) {
          const clean = fromPaise(toPaise(Number(val)));
          sp.shareAmount = clean;
          sp.excluded = clean === 0;
          sp.sharePercentage = null;
        }
      }

      exp.splitType = 'CUSTOM';
      exp.verificationStatus = 'PENDING_VERIFICATION';
      exp.verifiedByUserId = null;
      exp.verifiedAt = null;
      exp.verificationNote = `Shares edited by ${actor.fullName}; awaiting Room Admin verification.`;

      // Notify Room Admin
      const admins = db.groupMembers.filter(
        (gm) => gm.groupId === actorGm.groupId && gm.active && gm.role === 'GROUP_ADMIN'
      );
      for (const adminGm of admins) {
        if (adminGm.userId !== actor.id) {
          pushNotification(
            db,
            adminGm.userId,
            actorGm.groupId,
            'Edited Shares Need Verification',
            `${actor.fullName} updated member shares on "${exp.title}". Please verify the split.`,
            'VERIFY_SHARES',
            'expenses'
          );
        }
      }

      db.auditLogs.push({
        id: nextId(db, 'auditLogs'),
        groupId: actorGm.groupId,
        actorUserId: actor.id,
        entityType: 'EXPENSE',
        entityId: expenseId,
        action: 'EDIT_SPLITS',
        details: `${actor.fullName} updated individual member shares for "${exp.title}"`,
        createdAt: new Date().toISOString(),
      });
      saveDb(db);
      res.json(buildWorkspace(db, actor));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Room Admin verifies (and optionally adjusts) each member's share
  app.post('/api/expenses/:id/verify', requireAuth, (req: AuthedRequest, res) => {
    const expenseId = Number(req.params.id);
    const { decision, note, memberShares } = req.body as {
      decision: 'VERIFIED' | 'CHANGES_REQUESTED';
      note?: string;
      memberShares?: Record<string, number>;
    };
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    if (!actorGm || actorGm.role !== 'GROUP_ADMIN') {
      res.status(403).json({ error: 'Only the Room Admin can verify member shares.' });
      return;
    }
    const exp = db.expenses.find((e) => e.id === expenseId && !e.deleted && e.groupId === actorGm.groupId);
    if (!exp) {
      res.status(404).json({ error: 'Expense not found in your room.' });
      return;
    }

    const existingSplits = db.expenseSplits.filter((sp) => sp.expenseId === expenseId);
    if (memberShares) {
      const targetPaise = toPaise(exp.amount);
      let sumPaise = 0;
      for (const sp of existingSplits) {
        const val = memberShares[String(sp.userId)] !== undefined ? Number(memberShares[String(sp.userId)]) : sp.shareAmount;
        if (val < 0) {
          res.status(400).json({ error: 'Share amount cannot be negative.' });
          return;
        }
        sumPaise += toPaise(val);
      }
      if (sumPaise !== targetPaise) {
        res.status(400).json({
          error: `Adjusted shares (₹${fromPaise(sumPaise).toFixed(2)}) must sum to ₹${fromPaise(targetPaise).toFixed(2)}.`,
        });
        return;
      }
      for (const sp of existingSplits) {
        if (memberShares[String(sp.userId)] !== undefined) {
          const clean = fromPaise(toPaise(Number(memberShares[String(sp.userId)])));
          sp.shareAmount = clean;
          sp.excluded = clean === 0;
        }
      }
    }

    exp.verificationStatus = decision === 'CHANGES_REQUESTED' ? 'CHANGES_REQUESTED' : 'VERIFIED';
    exp.verifiedByUserId = actor.id;
    exp.verifiedAt = new Date().toISOString();
    exp.verificationNote = note?.trim() || '';

    const payer = db.users.find((u) => u.id === exp.paidByUserId);
    for (const sp of existingSplits) {
      if (sp.userId !== actor.id) {
        pushNotification(
          db,
          sp.userId,
          actorGm.groupId,
          exp.verificationStatus === 'VERIFIED' ? `Share Verified: ${exp.title}` : `Share Needs Edit: ${exp.title}`,
          exp.verificationStatus === 'VERIFIED'
            ? `Room Admin ${actor.fullName} verified your share of ₹${sp.shareAmount.toFixed(2)} for "${exp.title}" (paid by ${payer?.fullName || 'roommate'}).`
            : `Room Admin ${actor.fullName} requested changes on "${exp.title}": ${exp.verificationNote || 'Please review your share.'}`,
          'SHARE_VERIFICATION',
          exp.verificationStatus === 'VERIFIED' ? 'settlements' : 'expenses'
        );
      }
    }

    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: actorGm.groupId,
      actorUserId: actor.id,
      entityType: 'EXPENSE',
      entityId: expenseId,
      action: exp.verificationStatus === 'VERIFIED' ? 'VERIFY_SHARES' : 'REQUEST_SHARE_EDIT',
      details: `${actor.fullName} marked "${exp.title}" as ${exp.verificationStatus}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    const group = db.groups.find((g) => g.id === actorGm.groupId);
    const cat = db.categories.find((c) => c.id === exp.categoryId);
    const appUrl = getAppBaseUrl(req);
    for (const sp of existingSplits) {
      if (!sp.excluded && sp.shareAmount > 0 && sp.userId !== exp.paidByUserId) {
        const member = db.users.find((u) => u.id === sp.userId);
        if (member && member.emailVerified !== false) {
          void sendExpenseSplitNotificationEmail({
            to: member.email,
            memberName: member.fullName,
            payerName: payer?.fullName || 'Roommate',
            groupName: group?.groupName || 'Shared Room',
            title: exp.title,
            categoryName: cat?.name || 'Household',
            totalAmountInr: `₹${exp.amount.toFixed(2)}`,
            memberShareInr: `₹${sp.shareAmount.toFixed(2)}`,
            expenseDate: exp.expenseDate,
            statusLabel: exp.verificationStatus === 'VERIFIED' ? 'Verified' : 'Edit Requested',
            appUrl,
          });
        }
      }
    }

    res.json(buildWorkspace(db, actor));
  });

  app.delete('/api/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
    const expenseId = Number(req.params.id);
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    const exp = db.expenses.find((e) => e.id === expenseId && !e.deleted);
    if (!actorGm || !exp || exp.groupId !== actorGm.groupId) {
      res.status(404).json({ error: 'Expense not found in your room.' });
      return;
    }
    if (actorGm.role !== 'GROUP_ADMIN' && exp.paidByUserId !== actor.id) {
      res.status(403).json({ error: 'Only the payer or Room Admin can delete this expense.' });
      return;
    }
    exp.deleted = true;
    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: actorGm.groupId,
      actorUserId: actor.id,
      entityType: 'EXPENSE',
      entityId: expenseId,
      action: 'DELETE_EXPENSE',
      details: `Removed expense "${exp.title}" (₹${exp.amount.toFixed(2)})`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json(buildWorkspace(db, actor));
  });

  // Monthly Contributions
  app.post('/api/contributions', requireAuth, (req: AuthedRequest, res) => {
    const { userId, amount, contributionDate, fundType, notes } = req.body;
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    if (!actorGm) {
      res.status(403).json({ error: 'Join or create a room first.' });
      return;
    }
    const numericAmount = fromPaise(toPaise(Number(amount)));
    if (numericAmount <= 0) {
      res.status(400).json({ error: 'Contribution amount must be positive.' });
      return;
    }
    const targetUserId = Number(userId || actor.id);
    const dateStr = contributionDate || new Date().toISOString().slice(0, 10);
    const monthStr = dateStr.slice(0, 7);
    const contribId = nextId(db, 'contributions');
    db.contributions.push({
      id: contribId,
      groupId: actorGm.groupId,
      userId: targetUserId,
      amount: numericAmount,
      contributionMonth: monthStr,
      contributionDate: dateStr,
      fundType: fundType?.trim() || 'Common Grocery Fund',
      notes: notes?.trim() || '',
      createdAt: new Date().toISOString(),
    });

    const contributor = db.users.find((u) => u.id === targetUserId);
    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: actorGm.groupId,
      actorUserId: actor.id,
      entityType: 'CONTRIBUTION',
      entityId: contribId,
      action: 'ADD_CONTRIBUTION',
      details: `${contributor?.fullName || 'Member'} deposited ₹${numericAmount.toFixed(2)} to ${fundType || 'Common Grocery Fund'}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json(buildWorkspace(db, actor));
  });

  app.delete('/api/contributions/:id', requireAuth, (req: AuthedRequest, res) => {
    const contribId = Number(req.params.id);
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    const idx = db.contributions.findIndex((c) => c.id === contribId);
    if (!actorGm || idx === -1 || db.contributions[idx].groupId !== actorGm.groupId) {
      res.status(404).json({ error: 'Contribution record not found.' });
      return;
    }
    const target = db.contributions[idx];
    if (actorGm.role !== 'GROUP_ADMIN' && target.userId !== actor.id) {
      res.status(403).json({ error: 'Only the contributor or Room Admin can delete this deposit.' });
      return;
    }
    db.contributions.splice(idx, 1);
    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: actorGm.groupId,
      actorUserId: actor.id,
      entityType: 'CONTRIBUTION',
      entityId: contribId,
      action: 'DELETE_CONTRIBUTION',
      details: `Removed ₹${target.amount.toFixed(2)} deposit (${target.fundType})`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json(buildWorkspace(db, actor));
  });

  // Two-Step Settlement Workflow with Notifications
  app.post('/api/settlements/mark-paid', requireAuth, (req: AuthedRequest, res) => {
    const { receiverUserId, amount, paymentMethod, referenceNote, idempotencyKey } = req.body;
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    if (!actorGm) {
      res.status(403).json({ error: 'Join or create a room first.' });
      return;
    }
    const recvId = Number(receiverUserId);
    if (recvId === actor.id) {
      res.status(400).json({ error: 'Payer and receiver cannot be the same member.' });
      return;
    }
    const numericAmount = fromPaise(toPaise(Number(amount)));
    if (numericAmount <= 0) {
      res.status(400).json({ error: 'Settlement amount must be positive.' });
      return;
    }
    if (idempotencyKey && db.settlements.some((s) => s.idempotencyKey === idempotencyKey)) {
      res.status(400).json({ error: 'Duplicate payment submission prevented.' });
      return;
    }

    const receiver = db.users.find((u) => u.id === recvId);
    if (!receiver) {
      res.status(404).json({ error: 'Receiver not found.' });
      return;
    }

    const settlementId = nextId(db, 'settlements');
    const nowIso = new Date().toISOString();
    db.settlements.push({
      id: settlementId,
      groupId: actorGm.groupId,
      payerUserId: actor.id,
      receiverUserId: recvId,
      amount: numericAmount,
      status: 'MARKED_PAID',
      settlementMonth: nowIso.slice(0, 7),
      paymentMethod: paymentMethod || 'UPI QR',
      referenceNote: referenceNote?.trim() || 'Manual QR payment recorded',
      idempotencyKey: idempotencyKey || null,
      markedPaidAt: nowIso,
      confirmedAt: null,
      createdAt: nowIso,
    });

    pushNotification(
      db,
      recvId,
      actorGm.groupId,
      'Payment Marked — Confirm Receipt',
      `${actor.fullName} marked ₹${numericAmount.toFixed(2)} as paid via ${paymentMethod || 'UPI QR'}. Please confirm once received.`,
      'PAYMENT_MARKED',
      'settlements'
    );

    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: actorGm.groupId,
      actorUserId: actor.id,
      entityType: 'SETTLEMENT',
      entityId: settlementId,
      action: 'MARK_PAID',
      details: `${actor.fullName} marked ₹${numericAmount.toFixed(2)} paid to ${receiver.fullName}`,
      createdAt: nowIso,
    });
    saveDb(db);

    const group = db.groups.find((g) => g.id === actorGm.groupId);
    if (receiver.emailVerified !== false) {
      void sendSettlementNotificationEmail({
        to: receiver.email,
        recipientName: receiver.fullName,
        counterpartyName: actor.fullName,
        groupName: group?.groupName || 'Shared Room',
        amountInr: `₹${numericAmount.toFixed(2)}`,
        paymentMethod: paymentMethod || 'UPI QR',
        referenceNote: referenceNote?.trim() || 'Manual UPI payment recorded',
        kind: 'MARKED_PAID',
        appUrl: getAppBaseUrl(req),
      });
    }

    res.json(buildWorkspace(db, actor));
  });

  app.post('/api/settlements/:id/confirm', requireAuth, (req: AuthedRequest, res) => {
    const settlementId = Number(req.params.id);
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    const settlement = db.settlements.find((s) => s.id === settlementId);
    if (!actorGm || !settlement || settlement.groupId !== actorGm.groupId) {
      res.status(404).json({ error: 'Settlement record not found.' });
      return;
    }
    if (settlement.receiverUserId !== actor.id) {
      res.status(403).json({ error: 'Only the payment receiver can confirm receipt.' });
      return;
    }
    if (settlement.status === 'CONFIRMED') {
      res.status(400).json({ error: 'This payment has already been confirmed.' });
      return;
    }
    settlement.status = 'CONFIRMED';
    settlement.confirmedAt = new Date().toISOString();
    const payer = db.users.find((u) => u.id === settlement.payerUserId);

    if (payer) {
      pushNotification(
        db,
        payer.id,
        actorGm.groupId,
        'Payment Confirmed',
        `${actor.fullName} confirmed receipt of your ₹${settlement.amount.toFixed(2)} payment.`,
        'PAYMENT_CONFIRMED',
        'settlements'
      );
    }

    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: actorGm.groupId,
      actorUserId: actor.id,
      entityType: 'SETTLEMENT',
      entityId: settlement.id,
      action: 'CONFIRM_SETTLEMENT',
      details: `${actor.fullName} confirmed ₹${settlement.amount.toFixed(2)} received from ${payer?.fullName || 'member'}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    const group = db.groups.find((g) => g.id === actorGm.groupId);
    if (payer && payer.emailVerified !== false) {
      void sendSettlementNotificationEmail({
        to: payer.email,
        recipientName: payer.fullName,
        counterpartyName: actor.fullName,
        groupName: group?.groupName || 'Shared Room',
        amountInr: `₹${settlement.amount.toFixed(2)}`,
        paymentMethod: settlement.paymentMethod,
        referenceNote: settlement.referenceNote,
        kind: 'CONFIRMED',
        appUrl: getAppBaseUrl(req),
      });
    }

    res.json(buildWorkspace(db, actor));
  });

  app.post('/api/settlements/:id/dispute', requireAuth, (req: AuthedRequest, res) => {
    const settlementId = Number(req.params.id);
    const reason = String(req.body?.reason || '').trim();
    const db = loadDb();
    const actor = db.users.find((u) => u.id === req.authUser!.id)!;
    const actorGm = db.groupMembers.find((gm) => gm.userId === actor.id && gm.active);
    const settlement = db.settlements.find((s) => s.id === settlementId);
    if (!actorGm || !settlement || settlement.groupId !== actorGm.groupId) {
      res.status(404).json({ error: 'Settlement record not found.' });
      return;
    }
    if (settlement.receiverUserId !== actor.id) {
      res.status(403).json({ error: 'Only the payment receiver can flag a payment.' });
      return;
    }
    if (settlement.status !== 'MARKED_PAID') {
      res.status(400).json({ error: 'Only pending marked payments can be flagged.' });
      return;
    }
    settlement.status = 'DISPUTED';
    if (reason) {
      settlement.referenceNote = `${settlement.referenceNote ? `${settlement.referenceNote} · ` : ''}Disputed: ${reason}`;
    }
    const payer = db.users.find((u) => u.id === settlement.payerUserId);
    if (payer) {
      pushNotification(
        db,
        payer.id,
        actorGm.groupId,
        'Payment Not Received Yet',
        `${actor.fullName} flagged ₹${settlement.amount.toFixed(2)} as not received${reason ? `: ${reason}` : '.'}`,
        'PAYMENT_DISPUTED',
        'settlements'
      );
    }
    db.auditLogs.push({
      id: nextId(db, 'auditLogs'),
      groupId: actorGm.groupId,
      actorUserId: actor.id,
      entityType: 'SETTLEMENT',
      entityId: settlement.id,
      action: 'DISPUTE_SETTLEMENT',
      details: `${actor.fullName} flagged ₹${settlement.amount.toFixed(2)} from ${payer?.fullName || 'member'} as not received`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    const group = db.groups.find((g) => g.id === actorGm.groupId);
    if (payer && payer.emailVerified !== false) {
      void sendSettlementNotificationEmail({
        to: payer.email,
        recipientName: payer.fullName,
        counterpartyName: actor.fullName,
        groupName: group?.groupName || 'Shared Room',
        amountInr: `₹${settlement.amount.toFixed(2)}`,
        paymentMethod: settlement.paymentMethod,
        referenceNote: settlement.referenceNote,
        kind: 'DISPUTED',
        appUrl: getAppBaseUrl(req),
      });
    }

    res.json(buildWorkspace(db, actor));
  });

  // CSV Export (supports optional ?month=YYYY-MM)
  app.get('/api/reports/export/csv', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const monthFilter = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const workspace = buildWorkspace(db, req.authUser!);
    const rows = monthFilter
      ? workspace.expenses.filter((e) => e.expenseDate.startsWith(monthFilter))
      : workspace.expenses;
    const lines = ['ID,Date,Title,Category,Paid By,Split Type,Verification,Amount (INR)'];
    for (const e of rows) {
      const escapedTitle = `"${e.title.replace(/"/g, '""')}"`;
      lines.push(
        `${e.id},${e.expenseDate},${escapedTitle},${e.categoryName},${e.paidByName},${e.splitType},${e.verificationStatus},${e.amount.toFixed(2)}`
      );
    }
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="splitnest-expenses${monthFilter ? `-${monthFilter}` : ''}.csv"`
    );
    res.send(lines.join('\n'));
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SplitNest production server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
