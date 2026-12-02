'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  MailCheck,
  MessageSquareReply,
  RefreshCw,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { apiFetch, getToken, setToken } from '@/lib/api';

interface DashboardStats {
  totalProspects: number;
  sentEmails: number;
  realSentEmails: number;
  simulatedSentEmails: number;
  replies: number;
  interestedReplies: number;
  failedSends: number;
  activeCampaigns: number;
  connectedMailboxes: number;
  queuedJobs: number;
  dryRun: boolean;
  recentSends?: Array<{
    _id: string;
    toEmail: string;
    subject: string;
    stepNumber: number;
    dryRun: boolean;
    sentAt: string;
  }>;
  recentReplies?: Array<{
    _id: string;
    fromEmail: string;
    subject: string;
    classification: string;
    receivedAt: string;
  }>;
}

export default function HomePage() {
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('operator@outreach.local');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadStats = async () => {
    setRefreshing(true);
    try {
      const data = await apiFetch<DashboardStats>('/api/dashboard/stats');
      setStats(data);
    } catch {
      // handled by apiFetch
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const token = getToken();
    if (token) {
      setAuthed(true);
      loadStats();
    }
    setChecking(false);
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload = authMode === 'register' ? { name, email, password } : { email, password };
      const res = await apiFetch<{ token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setToken(res.token);
      setAuthed(true);
      loadStats();
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : authMode === 'register'
          ? 'Registration failed'
          : 'Login failed'
      );
    }
  };

  if (checking) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading...</div>;
  }

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 via-slate-950 to-indigo-950 p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-8">
          <div className="flex items-center gap-2.5 mb-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold">
              M
            </div>
            <h1 className="text-2xl font-bold text-slate-900">MiniOutreach</h1>
          </div>
          <p className="text-sm text-slate-500 mb-5">
            {authMode === 'login'
              ? 'Sign in to manage Nylas mailboxes and outreach campaigns.'
              : 'Create a new account to get started.'}
          </p>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-5">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setLoginError('');
              }}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                authMode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setEmail('');
                setPassword('');
                setLoginError('');
              }}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                authMode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Create account
            </button>
          </div>
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authMode === 'register' && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Subodh Kumar"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={authMode === 'register' ? 6 : undefined}
                placeholder={authMode === 'register' ? 'Minimum 6 characters' : 'Enter password'}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {loginError && (
              <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
                {loginError}
              </div>
            )}
            <button
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 rounded-lg text-sm transition-colors shadow-sm"
            >
              {authMode === 'register' ? 'Create account' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const replyRate =
    stats && stats.sentEmails > 0
      ? `${Math.round((stats.replies / stats.sentEmails) * 100)}% reply rate`
      : 'No sends yet';

  const cards = [
    {
      label: 'Total Prospects',
      value: stats?.totalProspects ?? '—',
      icon: Users,
      iconBg: 'bg-blue-50 text-blue-600',
    },
    {
      label: 'Sent Emails',
      value: stats?.sentEmails ?? '—',
      sub: stats ? `${stats.realSentEmails} real · ${stats.simulatedSentEmails} dry-run` : undefined,
      icon: MailCheck,
      iconBg: 'bg-indigo-50 text-indigo-600',
    },
    {
      label: 'Replies',
      value: stats?.replies ?? '—',
      sub: replyRate,
      icon: MessageSquareReply,
      iconBg: 'bg-violet-50 text-violet-600',
    },
    {
      label: 'Interested Replies',
      value: stats?.interestedReplies ?? '—',
      accent: 'text-emerald-600',
      icon: Sparkles,
      iconBg: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Failed Sends',
      value: stats?.failedSends ?? '—',
      accent: stats?.failedSends ? 'text-red-600' : undefined,
      icon: AlertTriangle,
      iconBg: stats?.failedSends ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-500',
    },
    {
      label: 'Active Campaigns',
      value: stats?.activeCampaigns ?? '—',
      sub: `${stats?.queuedJobs ?? 0} jobs queued`,
      icon: Send,
      iconBg: 'bg-amber-50 text-amber-600',
    },
  ];

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">Outreach performance and pipeline health</p>
        </div>
        <div className="flex items-center gap-2.5">
          {stats?.dryRun ? (
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
              DRY_RUN=true (Simulated)
            </span>
          ) : (
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
              LIVE MODE
            </span>
          )}
          <button
            onClick={loadStats}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs hover:shadow-sm transition-shadow"
            >
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {c.label}
                </div>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${c.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className={`text-3xl font-bold mt-2 ${c.accent || 'text-slate-900'}`}>
                {c.value}
              </div>
              {c.sub && <div className="text-xs text-slate-500 mt-1">{c.sub}</div>}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Recent Sent Emails</h2>
            <Link href="/jobs" className="text-xs text-indigo-600 hover:underline">
              View Jobs →
            </Link>
          </div>
          {!stats?.recentSends?.length ? (
            <div className="text-xs text-slate-400 py-4">No emails sent yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.recentSends.map((s) => (
                <div key={s._id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 truncate">{s.toEmail}</div>
                    <div className="text-xs text-slate-500 truncate">
                      Step {s.stepNumber} · {s.subject}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {s.dryRun ? 'DRY_RUN' : new Date(s.sentAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Recent Replies</h2>
            <Link href="/inbox" className="text-xs text-indigo-600 hover:underline">
              Open Inbox →
            </Link>
          </div>
          {!stats?.recentReplies?.length ? (
            <div className="text-xs text-slate-400 py-4">No replies received yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.recentReplies.map((r) => (
                <div key={r._id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 truncate">{r.fromEmail}</div>
                    <div className="text-xs text-slate-500 truncate">{r.subject}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 shrink-0">
                    {r.classification}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-indigo-600" />
          End-to-End Workflow
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <Link
            href="/mailboxes"
            className="p-4 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors"
          >
            <div className="font-semibold text-slate-900">1. Connect Mailbox</div>
            <div className="text-xs text-slate-500 mt-1">
              {stats?.connectedMailboxes ?? 0} connected via Nylas OAuth
            </div>
          </Link>
          <Link
            href="/campaigns"
            className="p-4 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors"
          >
            <div className="font-semibold text-slate-900">2. Launch Sequence</div>
            <div className="text-xs text-slate-500 mt-1">
              Create steps, import CSV prospects, and activate
            </div>
          </Link>
          <Link
            href="/inbox"
            className="p-4 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors"
          >
            <div className="font-semibold text-slate-900">3. Track Replies & Jobs</div>
            <div className="text-xs text-slate-500 mt-1">
              Auto-stop on reply with classification in Inbox
            </div>
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
