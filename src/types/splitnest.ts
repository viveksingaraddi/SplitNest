export type AccountRole = 'ROOM_ADMIN' | 'ROOM_MEMBER';
export type GroupRole = 'GROUP_ADMIN' | 'MEMBER';
export type SplitType = 'EQUAL' | 'CUSTOM' | 'PERCENTAGE' | 'EXCLUDED';
export type VerificationStatus = 'PENDING_VERIFICATION' | 'VERIFIED' | 'CHANGES_REQUESTED';
export type SettlementStatus = 'PENDING' | 'MARKED_PAID' | 'CONFIRMED' | 'DISPUTED';

export interface UserProfile {
  id: number;
  fullName: string;
  email: string;
  phoneNumber: string;
  upiId: string;
  accountRole: AccountRole;
  qrCodeDataUrl: string | null;
  tourCompleted: boolean;
  emailVerified?: boolean;
  createdAt: string;
}

export interface RoomGroup {
  id: number;
  groupName: string;
  addressLabel: string;
  inviteCode: string;
  monthlyBudgetTarget: number;
  currencyCode: string;
  createdByUserId: number;
  createdAt: string;
}

export interface RoomInvitationView {
  id: number;
  groupId: number;
  groupName: string;
  addressLabel: string;
  inviteCode: string;
  invitedByName: string;
  invitedEmail: string;
  invitedName: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED';
  createdAt: string;
}

export interface GroupMemberView {
  id: number;
  groupId: number;
  userId: number;
  fullName: string;
  email: string;
  upiId: string;
  qrCodeDataUrl: string | null;
  role: GroupRole;
  active: boolean;
  joinedAt: string;
  leftAt: string | null;
  totalContributed: number;
  totalPaid: number;
}

export interface ExpenseCategory {
  id: number;
  name: string;
  isGroceryCategory: boolean;
  description: string;
}

export interface ExpenseSplitView {
  userId: number;
  userName: string;
  shareAmount: number;
  sharePercentage: number | null;
  excluded: boolean;
}

export interface ExpenseView {
  id: number;
  groupId: number;
  title: string;
  amount: number;
  categoryId: number;
  categoryName: string;
  isGroceryCategory: boolean;
  expenseDate: string;
  paidByUserId: number;
  paidByName: string;
  paidByUpiId: string;
  paidByQrCodeDataUrl: string | null;
  splitType: SplitType;
  verificationStatus: VerificationStatus;
  verifiedByName: string | null;
  verifiedAt: string | null;
  verificationNote: string;
  description: string;
  receiptDataUrl: string | null;
  createdAt: string;
  splits: ExpenseSplitView[];
}

export interface ContributionView {
  id: number;
  groupId: number;
  userId: number;
  userName: string;
  amount: number;
  contributionMonth: string;
  contributionDate: string;
  fundType: string;
  notes: string;
  createdAt: string;
}

export interface MemberBalanceView {
  userId: number;
  fullName: string;
  upiId: string;
  qrCodeDataUrl: string | null;
  active: boolean;
  totalPaid: number;
  totalShare: number;
  totalContributed: number;
  netBalance: number;
}

export interface SettlementSuggestion {
  payerUserId: number;
  payerName: string;
  receiverUserId: number;
  receiverName: string;
  receiverUpiId: string;
  receiverQrCodeDataUrl: string | null;
  amount: number;
}

export interface SettlementRecord {
  id: number;
  groupId: number;
  payerUserId: number;
  payerName: string;
  receiverUserId: number;
  receiverName: string;
  receiverQrCodeDataUrl: string | null;
  amount: number;
  status: SettlementStatus;
  settlementMonth: string;
  paymentMethod: string;
  referenceNote: string;
  markedPaidAt: string | null;
  confirmedAt: string | null;
  createdAt: string;
}

export interface NotificationView {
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

export interface AuditLogView {
  id: number;
  groupId: number | null;
  actorUserId: number;
  actorName: string;
  entityType: string;
  entityId: number;
  action: string;
  details: string;
  createdAt: string;
}

export interface DashboardSummary {
  month: string;
  totalMonthlyExpenses: number;
  totalGroceryExpenses: number;
  totalMonthlyContributions: number;
  totalOutstandingBalances: number;
  pendingVerificationsCount: number;
  myPendingToPayTotal: number;
  myPendingToReceiveTotal: number;
  memberBalances: MemberBalanceView[];
  settlementSuggestions: SettlementSuggestion[];
  myPayables: SettlementSuggestion[];
  myReceivables: SettlementSuggestion[];
  categoryTotals: Array<{ name: string; amount: number; isGrocery: boolean }>;
  monthlyTrend: Array<{ month: string; expenses: number; contributions: number }>;
}

export interface EmailDeliveryResult {
  sent: boolean;
  configured: boolean;
  reason?: string | null;
}

export interface WorkspacePayload {
  user: UserProfile;
  group: RoomGroup | null;
  myRole: GroupRole | null;
  pendingInvitations: RoomInvitationView[];
  groupInvitations: RoomInvitationView[];
  members: GroupMemberView[];
  categories: ExpenseCategory[];
  expenses: ExpenseView[];
  contributions: ContributionView[];
  settlements: SettlementRecord[];
  notifications: NotificationView[];
  auditLogs: AuditLogView[];
  dashboard: DashboardSummary | null;
  emailDelivery?: EmailDeliveryResult;
}
