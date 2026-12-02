'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface MailboxItem {
  _id: string;
  email: string;
  provider: string;
  grantId: string;
  status: 'connected' | 'disconnected';
  dailyLimit: number;
  sentToday: number;
  connectedAt: string;
}

export default function MailboxesPage() {
  const [mailboxes, setMailboxes] = useState<MailboxItem[]>([]);
  const [nylasConfigured, setNylasConfigured] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadMailboxes = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ mailboxes: MailboxItem[]; nylasConfigured: boolean }>(
        '/api/mailboxes'
      );
      setMailboxes(data.mailboxes);
      setNylasConfigured(data.nylasConfigured);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load mailboxes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('connected') === '1') {
        setNotice('Mailbox connected successfully via Nylas OAuth.');
      } else if (params.get('error')) {
        setError(params.get('error') || 'OAuth failed');
      }
    }
    loadMailboxes();
  }, []);

  const handleConnectNylas = async () => {
    setError('');
    try {
      const res = await apiFetch<{ url: string }>('/api/mailboxes/nylas/connect');
      window.location.href = res.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initiate Nylas OAuth');
    }
  };

  const handleDisconnect = async (id: string) => {
    setError('');
    try {
      await apiFetch(`/api/mailboxes/${id}/disconnect`, { method: 'POST' });
      await loadMailboxes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disconnect failed');
    }
  };

  const handleDelete = async (id: string) => {
    setError('');
    try {
      await apiFetch(`/api/mailboxes/${id}`, { method: 'DELETE' });
      await loadMailboxes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <AppShell>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Mailboxes</h1>
          <p className="text-sm text-slate-500">Connect your Nylas sender mailbox via OAuth</p>
        </div>
        <button
          onClick={handleConnectNylas}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          + Connect Nylas Mailbox
        </button>
      </div>

      {!nylasConfigured && (
        <div className="mb-4 p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800">
          Nylas credentials (`NYLAS_CLIENT_ID`, `NYLAS_API_KEY`) are not configured yet in the backend `.env`.
        </div>
      )}

      {notice && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading mailboxes...</div>
        ) : mailboxes.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No mailboxes connected yet. Click &ldquo;Connect Nylas Mailbox&rdquo; to authorize one.
          </div>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Provider</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Daily Quota (UTC)</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {mailboxes.map((mb) => (
                <tr key={mb._id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{mb.email}</td>
                  <td className="px-4 py-3 text-slate-600 capitalize">{mb.provider}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        mb.status === 'connected'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {mb.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium w-12">
                        {mb.sentToday} / {mb.dailyLimit}
                      </span>
                      <div className="w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full"
                          style={{
                            width: `${Math.min(100, Math.round((mb.sentToday / Math.max(1, mb.dailyLimit)) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right space-x-3">
                    {mb.status === 'connected' ? (
                      <button
                        onClick={() => handleDisconnect(mb._id)}
                        className="text-red-600 hover:text-red-800 text-xs font-medium"
                      >
                        Disconnect
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={handleConnectNylas}
                          className="text-indigo-600 hover:text-indigo-800 text-xs font-medium"
                        >
                          Connect
                        </button>
                        <button
                          onClick={() => handleDelete(mb._id)}
                          className="text-slate-500 hover:text-red-600 text-xs font-medium"
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AppShell>
  );
}
