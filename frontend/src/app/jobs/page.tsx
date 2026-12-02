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

const STATUSES = ['', 'queued', 'processing', 'sent', 'failed', 'cancelled'];

export default function JobsPage() {
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [statusFilter, setStatusFilter] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);

  const load = async (status = statusFilter) => {
    const query = status ? `?status=${status}` : '';
    const data = await apiFetch<{ jobs: JobItem[]; statusCounts: Record<string, number> }>(
      `/api/jobs${query}`
    );
    setJobs(data.jobs);
    setCounts(data.statusCounts);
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
    </AppShell>
  );
}
