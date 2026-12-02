'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface JobItem {
  _id: string;
  stepNumber: number;
  status: string;
  dueAt: string;
  attempts: number;
  maxAttempts: number;
  dryRun: boolean;
  lastError?: string;
  cancelReason?: string;
  providerMessageId?: string;
  campaignId?: { name: string };
  prospectId?: { email: string };
}

interface WebhookLogItem {
  _id: string;
  eventId: string;
  type: string;
  status: string;
  note?: string;
  processedAt: string;
}

const STATUSES = ['', 'queued', 'processing', 'sent', 'failed', 'cancelled'];

export default function JobsPage() {
  const [view, setView] = useState<'jobs' | 'webhooks'>('jobs');
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLogItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [statusFilter, setStatusFilter] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);

  const load = async (status = statusFilter) => {
    const query = status ? `?status=${status}` : '';
    const [jobsData, logsData] = await Promise.all([
      apiFetch<{ jobs: JobItem[]; statusCounts: Record<string, number> }>(`/api/jobs${query}`),
      apiFetch<{ events: WebhookLogItem[] }>('/api/webhooks/logs'),
    ]);
    setJobs(jobsData.jobs);
    setCounts(jobsData.statusCounts);
    setWebhookLogs(logsData.events);
  };

  useEffect(() => {
    load(statusFilter);
  }, [statusFilter]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => load(statusFilter), 3000);
    return () => clearInterval(timer);
  }, [autoRefresh, statusFilter]);

  const handleRetry = async (jobId: string) => {
    await apiFetch(`/api/jobs/${jobId}/retry`, { method: 'POST' });
    await load(statusFilter);
  };

  const handleRunTick = async () => {
    await apiFetch('/api/jobs/tick', { method: 'POST' });
    await load(statusFilter);
  };

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Send Jobs</h1>
          <p className="text-sm text-slate-500">Worker queue, retries, and delivery status</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="rounded"
            />
            Auto-refresh (3s)
          </label>
          <button
            onClick={handleRunTick}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            Process Due Jobs
          </button>
          <button
            onClick={() => load(statusFilter)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium bg-white hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between border-b border-slate-200 mb-4">
        <div className="flex gap-4">
          <button
            onClick={() => setView('jobs')}
            className={`pb-2.5 text-sm font-medium border-b-2 -mb-px ${
              view === 'jobs'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Send Jobs ({Object.values(counts).reduce((a, b) => a + b, 0)})
          </button>
          <button
            onClick={() => setView('webhooks')}
            className={`pb-2.5 text-sm font-medium border-b-2 -mb-px ${
              view === 'webhooks'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Webhook Event Logs ({webhookLogs.length})
          </button>
        </div>
      </div>

      {view === 'jobs' && (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            {STATUSES.map((s) => (
              <button
                key={s || 'all'}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                  statusFilter === s
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {s ? `${s} (${counts[s] ?? 0})` : 'All'}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            {jobs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No jobs found.</div>
            ) : (
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Prospect</th>
                    <th className="px-4 py-2.5 font-medium">Campaign</th>
                    <th className="px-4 py-2.5 font-medium">Step</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Attempts</th>
                    <th className="px-4 py-2.5 font-medium">Due At</th>
                    <th className="px-4 py-2.5 font-medium">Notes / Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {jobs.map((j) => (
                    <tr key={j._id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {j.prospectId?.email || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{j.campaignId?.name || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600">{j.stepNumber}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            j.status === 'sent'
                              ? 'bg-emerald-100 text-emerald-700'
                              : j.status === 'failed'
                              ? 'bg-red-100 text-red-700'
                              : j.status === 'cancelled'
                              ? 'bg-slate-200 text-slate-700'
                              : 'bg-indigo-100 text-indigo-700'
                          }`}
                        >
                          {j.status}
                        </span>
                        {j.dryRun && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                            DRY_RUN
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {j.attempts}/{j.maxAttempts}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-500">
                        {new Date(j.dueAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 max-w-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            {j.lastError || j.cancelReason || j.providerMessageId || '—'}
                          </span>
                          {j.status === 'failed' && (
                            <button
                              onClick={() => handleRetry(j._id)}
                              className="text-indigo-600 hover:underline font-medium shrink-0"
                            >
                              Retry
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {view === 'webhooks' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          {webhookLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No webhook events logged yet.</div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Event ID</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Note</th>
                  <th className="px-4 py-2.5 font-medium">Processed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {webhookLogs.map((w) => (
                  <tr key={w._id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{w.eventId}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{w.type}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          w.status === 'processed'
                            ? 'bg-emerald-100 text-emerald-700'
                            : w.status === 'failed'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {w.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{w.note || '—'}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-400">
                      {new Date(w.processedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </AppShell>
  );
}
