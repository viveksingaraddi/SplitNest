import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Home,
  ReceiptIndianRupee,
  PiggyBank,
  ArrowLeftRight,
  FileBarChart2,
  UserCircle2,
  LogOut,
  Menu,
  X,
  Bell,
  HelpCircle,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch } from './utils/format';
import { AuthScreen } from './components/AuthScreen';
import { RoomOnboarding } from './components/RoomOnboarding';
import { AddExpenseModal } from './components/AddExpenseModal';
import { TourModal } from './components/TourModal';
import { DashboardView } from './components/DashboardView';
import { MyRoomView } from './components/MyRoomView';
import { ExpensesView } from './components/ExpensesView';
import { ContributionsView } from './components/ContributionsView';
import { SettlementsView } from './components/SettlementsView';
import { ReportsView } from './components/ReportsView';
import { ProfileView } from './components/ProfileView';
import type { WorkspacePayload } from './types/splitnest';

type NavTab = 'dashboard' | 'room' | 'expenses' | 'contributions' | 'settlements' | 'reports' | 'profile';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'room', label: 'My Room', icon: Home },
  { id: 'expenses', label: 'Expenses', icon: ReceiptIndianRupee },
  { id: 'contributions', label: 'Contributions', icon: PiggyBank },
  { id: 'settlements', label: 'Settlements', icon: ArrowLeftRight },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'profile', label: 'Profile & QR', icon: UserCircle2 },
];

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [loadingSession, setLoadingSession] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [showTour, setShowTour] = useState(false);

  const [resetToken, setResetToken] = useState<string | null>(null);
  const [initialInviteCode, setInitialInviteCode] = useState<string>('');
  const [activationNotice, setActivationNotice] = useState<string | null>(null);
  const [activationError, setActivationError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const actTok = params.get('activate');
    const rstTok = params.get('reset');
    const invCode = params.get('invite');

    if (actTok || rstTok || invCode) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (invCode) {
      setInitialInviteCode(invCode.trim().toUpperCase());
    }

    if (actTok) {
      setLoadingSession(true);
      apiFetch<{ token: string; workspace: WorkspacePayload }>('/api/auth/activate', {
        method: 'POST',
        body: JSON.stringify({ token: actTok }),
      })
        .then((res) => {
          setToken(res.token);
          setWorkspace(res.workspace);
          setActivationNotice('Email verified! Your SplitNest account is now active.');
          if (res.workspace.group && !res.workspace.user.tourCompleted) {
            setShowTour(true);
          }
        })
        .catch((err: Error) => {
          setActivationError(err.message);
        })
        .finally(() => setLoadingSession(false));
      return;
    }

    if (rstTok) {
      setResetToken(rstTok);
      setLoadingSession(false);
      return;
    }

    setLoadingSession(true);
    apiFetch<WorkspacePayload>(`/api/workspace?month=${encodeURIComponent(selectedMonth)}`)
      .then((ws) => {
        setWorkspace(ws);
        if (ws.group && !ws.user.tourCompleted) {
          setShowTour(true);
        }
      })
      .catch(() => {
        setWorkspace(null);
      })
      .finally(() => setLoadingSession(false));
  }, []);

  const refreshMonthWorkspace = (month: string) => {
    setSelectedMonth(month);
    apiFetch<WorkspacePayload>(`/api/workspace?month=${encodeURIComponent(month)}`, {}, token)
      .then((ws) => setWorkspace(ws))
      .catch(() => {});
  };

  const handleAuthenticated = (newToken: string, ws: WorkspacePayload) => {
    setToken(newToken);
    setWorkspace(ws);
    setResetToken(null);
    setActivationError(null);
    setActiveTab('dashboard');
    if (ws.group && !ws.user.tourCompleted) {
      setShowTour(true);
    }
  };

  const handleWorkspaceUpdated = (ws: WorkspacePayload) => {
    const wasWithoutGroup = !workspace?.group;
    setWorkspace(ws);
    if (wasWithoutGroup && ws.group && !ws.user.tourCompleted) {
      setShowTour(true);
    }
  };

  const handleLogout = async () => {
    await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token).catch(() => {});
    setToken(null);
    setWorkspace(null);
    setActivationNotice(null);
    setShowTour(false);
  };

  const handleCompleteTour = async (jumpTab?: string) => {
    setShowTour(false);
    if (jumpTab) {
      setActiveTab(jumpTab as NavTab);
    }
    if (workspace && !workspace.user.tourCompleted) {
      const ws = await apiFetch<WorkspacePayload>('/api/profile/complete-tour', { method: 'POST' }, token).catch(
        () => null
      );
      if (ws) setWorkspace(ws);
    }
  };

  const handleMarkNotifRead = async (notifId: number, targetTab: string) => {
    const ws = await apiFetch<WorkspacePayload>(
      `/api/notifications/${notifId}/read`,
      { method: 'POST' },
      token
    ).catch(() => null);
    if (ws) setWorkspace(ws);
    setNotifOpen(false);
    if (targetTab) setActiveTab(targetTab as NavTab);
  };

  const handleMarkAllRead = async () => {
    const ws = await apiFetch<WorkspacePayload>('/api/notifications/read-all', { method: 'POST' }, token).catch(
      () => null
    );
    if (ws) setWorkspace(ws);
  };

  if (loadingSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 w-full max-w-sm space-y-3">
          <div className="h-5 w-32 bg-slate-200 rounded animate-pulse" />
          <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-4 w-2/3 bg-slate-100 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <AuthScreen
        onAuthenticated={handleAuthenticated}
        initialResetToken={resetToken}
        initialActivationError={activationError}
        initialInviteCode={initialInviteCode}
      />
    );
  }

  if (!workspace.group) {
    return (
      <RoomOnboarding
        token={token || ''}
        workspace={workspace}
        initialInviteCode={initialInviteCode}
        activationNotice={activationNotice}
        onDismissNotice={() => setActivationNotice(null)}
        onUpdated={handleWorkspaceUpdated}
        onLogout={handleLogout}
      />
    );
  }

  const unreadCount = workspace.notifications.filter((n) => !n.read).length;

  const navigate = (tab: string) => {
    setActiveTab(tab as NavTab);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 justify-between no-print">
        <div className="p-5 space-y-6">
          <div className="pb-4 border-b border-slate-200">
            <div className="text-xl font-bold tracking-tight text-slate-900">SplitNest</div>
            <div className="text-xs text-slate-500 mt-1 truncate">{workspace.group.groupName}</div>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-5 border-t border-slate-200 space-y-3">
          <button
            type="button"
            onClick={() => setShowTour(true)}
            className="w-full py-2 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center justify-center gap-1.5"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Feature Tour</span>
          </button>

          <div>
            <div className="text-xs font-semibold text-slate-900 truncate">{workspace.user.fullName}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {workspace.myRole === 'GROUP_ADMIN' ? 'Room Admin' : 'Room Member'} · {workspace.user.email}
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Top Bar with Person-Specific Notifications Bell */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-8 py-3 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 text-slate-700 rounded-lg hover:bg-slate-100"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <span className="lg:hidden text-lg font-bold text-slate-900 whitespace-nowrap">SplitNest</span>
            <span className="hidden lg:inline text-xs font-medium text-slate-500">
              {workspace.group.groupName} · {workspace.myRole === 'GROUP_ADMIN' ? 'Room Admin' : 'Room Member'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 relative">
            <button
              type="button"
              onClick={() => setNotifOpen(!notifOpen)}
              aria-label="Open personal notifications"
              className="relative p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowAddExpense(true)}
              className="px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap"
            >
              + Add Expense
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">Your Notifications</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {workspace.notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">No notifications yet.</div>
                  ) : (
                    workspace.notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => handleMarkNotifRead(n.id, n.targetTab)}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                          !n.read ? 'bg-slate-50/90' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs ${!n.read ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>
                            {n.title}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">
                            {n.createdAt.slice(0, 10)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-1 leading-snug">{n.message}</div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-1 no-print">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg ${
                    activeTab === item.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowTour(true);
              }}
              className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              <HelpCircle className="w-4 h-4" />
              <span>Feature Tour</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 rounded-lg"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1">
          <div className="max-w-7xl mx-auto p-5 sm:p-8 space-y-5">
            {activationNotice && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3 text-sm text-emerald-900">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{activationNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActivationNotice(null)}
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardView
                token={token || ''}
                workspace={workspace}
                selectedMonth={selectedMonth}
                onMonthChange={refreshMonthWorkspace}
                onOpenAddExpense={() => setShowAddExpense(true)}
                onNavigate={navigate}
                onUpdated={setWorkspace}
              />
            )}
            {activeTab === 'room' && (
              <MyRoomView token={token || ''} workspace={workspace} onUpdated={setWorkspace} />
            )}
            {activeTab === 'expenses' && (
              <ExpensesView
                token={token || ''}
                workspace={workspace}
                onOpenAddExpense={() => setShowAddExpense(true)}
                onUpdated={setWorkspace}
              />
            )}
            {activeTab === 'contributions' && (
              <ContributionsView token={token || ''} workspace={workspace} onUpdated={setWorkspace} />
            )}
            {activeTab === 'settlements' && (
              <SettlementsView token={token || ''} workspace={workspace} onUpdated={setWorkspace} />
            )}
            {activeTab === 'reports' && <ReportsView token={token || ''} workspace={workspace} />}
            {activeTab === 'profile' && (
              <ProfileView token={token || ''} workspace={workspace} onUpdated={setWorkspace} />
            )}
          </div>
        </main>
      </div>

      {showAddExpense && (
        <AddExpenseModal
          token={token || ''}
          currentUserId={workspace.user.id}
          categories={workspace.categories}
          members={workspace.members}
          onClose={() => setShowAddExpense(false)}
          onSaved={(ws) => {
            setWorkspace(ws);
            setShowAddExpense(false);
          }}
        />
      )}

      {showTour && (
        <TourModal
          accountRole={workspace.user.accountRole}
          userName={workspace.user.fullName}
          onComplete={handleCompleteTour}
        />
      )}
    </div>
  );
}
