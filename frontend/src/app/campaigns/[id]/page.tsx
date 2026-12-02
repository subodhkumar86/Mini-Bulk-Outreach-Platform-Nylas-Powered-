'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface ProspectItem {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  title: string;
  status: string;
  currentStep: number;
  lastThreadId?: string;
  replyClassification?: string;
}

interface SentMessageItem {
  _id: string;
  stepNumber: number;
  toEmail: string;
  subject: string;
  body: string;
  providerMessageId: string;
  providerThreadId: string;
  dryRun: boolean;
  sentAt: string;
}

interface CampaignDetail {
  _id: string;
  name: string;
  status: string;
  mailboxId?: { email: string; status: string };
  steps: Array<{ stepNumber: number; delayMinutes: number; subject: string; body: string }>;
}

interface ImportReport {
  imported: number;
  skippedDuplicates: string[];
  invalidRows: Array<{ rowNumber: number; email?: string; reason: string }>;
}

const SAMPLE_CSV = `firstName,lastName,email,company,title
Aisha,Khan,aisha.test@example.com,Northwind Labs,Head of Growth
Rohan,Mehta,rohan.test@example.com,BrightForge,Founder
Priya,Nair,priya.test@example.com,CloudNest,VP Sales
Daniel,Okoye,daniel.test@example.com,PixelRiver,Marketing Manager
Sara,Ali,sara.test@example.com,OrbitOps,CEO`;

const REPLY_PRESETS = [
  { label: 'Interested', text: 'Sounds good — can we do a quick call Thursday?' },
  { label: 'Not Interested', text: 'Not interested, please remove me from your list.' },
  { label: 'OOO Auto-Reply', text: 'I am out of office until April 5th with limited access to email.' },
  { label: 'Other', text: 'Who is this and how did you get my email?' },
];

export default function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [prospects, setProspects] = useState<ProspectItem[]>([]);
  const [sentMessages, setSentMessages] = useState<SentMessageItem[]>([]);
  const [activeTab, setActiveTab] = useState<'prospects' | 'sent' | 'steps'>('prospects');
  const [prospectSearch, setProspectSearch] = useState('');
  const [prospectStatusFilter, setProspectStatusFilter] = useState('');
  const [previewVars, setPreviewVars] = useState(true);
  const [csvText, setCsvText] = useState('');
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Simulate reply modal state
  const [replyTarget, setReplyTarget] = useState<ProspectItem | null>(null);
  const [replyBody, setReplyBody] = useState(REPLY_PRESETS[0].text);
  const [simulating, setSimulating] = useState(false);

  const load = async () => {
    try {
      const data = await apiFetch<{
        campaign: CampaignDetail;
        prospects: ProspectItem[];
        sentMessages: SentMessageItem[];
      }>(`/api/campaigns/${id}`);
      setCampaign(data.campaign);
      setProspects(data.prospects);
      setSentMessages(data.sentMessages || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load campaign');
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  // Auto-poll while campaign is active so sends & replies update live
  useEffect(() => {
    if (campaign?.status !== 'active') return;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [campaign?.status, id]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setImportReport(null);
    try {
      const report = await apiFetch<ImportReport>(`/api/campaigns/${id}/prospects/import`, {
        method: 'POST',
        body: JSON.stringify({ csv: csvText }),
      });
      setImportReport(report);
      setCsvText('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const handleActivate = async () => {
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{ scheduledJobs: number }>(`/api/campaigns/${id}/activate`, {
        method: 'POST',
      });
      setMessage(`Campaign activated (${res.scheduledJobs} step-1 jobs queued).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation failed');
    }
  };

  const handlePauseResume = async () => {
    if (!campaign) return;
    setError('');
    const action = campaign.status === 'active' ? 'pause' : 'resume';
    try {
      await apiFetch(`/api/campaigns/${id}/${action}`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handleSimulateReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTarget) return;
    setSimulating(true);
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{
        status: string;
        classification?: string;
        cancelledJobs?: number;
      }>('/api/webhooks/simulate-reply', {
        method: 'POST',
        body: JSON.stringify({
          fromEmail: replyTarget.email,
          fromName: `${replyTarget.firstName} ${replyTarget.lastName}`.trim(),
          threadId: replyTarget.lastThreadId,
          subject: `Re: Outreach to ${replyTarget.company || replyTarget.firstName}`,
          body: replyBody,
        }),
      });
      setMessage(
        `Simulated reply (${res.status}): classified as ${res.classification || 'N/A'}, cancelled ${
          res.cancelledJobs ?? 0
        } queued job(s).`
      );
      setReplyTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setSimulating(false);
    }
  };

  if (!campaign) {
    return (
      <AppShell>
        <div className="text-sm text-slate-500">{error || 'Loading campaign...'}</div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mb-4">
        <Link href="/campaigns" className="text-xs text-indigo-600 hover:underline">
          ← Back to Campaigns
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{campaign.name}</h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                campaign.status === 'active'
                  ? 'bg-emerald-100 text-emerald-700'
                  : campaign.status === 'paused'
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {campaign.status}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Mailbox: {campaign.mailboxId?.email || '—'} · {prospects.length} prospects ·{' '}
            {sentMessages.length} sent
          </p>
        </div>
        <div className="flex gap-2">
          {campaign.status === 'draft' && (
            <button
              onClick={handleActivate}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-medium shadow-xs"
            >
              Activate Campaign
            </button>
          )}
          {(campaign.status === 'active' || campaign.status === 'paused') && (
            <button
              onClick={handlePauseResume}
              className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium"
            >
              {campaign.status === 'active' ? 'Pause' : 'Resume'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">
          {message}
        </div>
      )}

      {/* CSV Importer */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-semibold text-slate-900">Import Prospects CSV</h2>
          <button
            type="button"
            onClick={() => setCsvText(SAMPLE_CSV)}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Load Sample CSV (5 prospects)
          </button>
        </div>
        <form onSubmit={handleImport} className="space-y-3">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileUpload}
            className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-medium"
          />
          <textarea
            rows={4}
            required
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="firstName,lastName,email,company,title"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
          />
          <button
            type="submit"
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            Import CSV
          </button>
        </form>
        {importReport && (
          <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div className="font-semibold text-slate-800">
              Imported: {importReport.imported} · Duplicates skipped:{' '}
              {importReport.skippedDuplicates.length} · Invalid rows:{' '}
              {importReport.invalidRows.length}
            </div>
            {importReport.invalidRows.map((r, i) => (
              <div key={i} className="text-red-600">
                Row {r.rowNumber}: {r.reason}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-4 border-b border-slate-200">
        {[
          { key: 'prospects', label: `Prospects (${prospects.length})` },
          { key: 'sent', label: `Sent Emails (${sentMessages.length})` },
          { key: 'steps', label: `Sequence Steps (${campaign.steps.length})` },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key as typeof activeTab)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
              activeTab === t.key
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'prospects' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="p-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={prospectSearch}
              onChange={(e) => setProspectSearch(e.target.value)}
              placeholder="Search name, email, or company..."
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white w-64"
            />
            <select
              value={prospectStatusFilter}
              onChange={(e) => setProspectStatusFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
            >
              <option value="">All Statuses</option>
              <option value="pending">pending</option>
              <option value="active">active</option>
              <option value="replied">replied</option>
              <option value="completed">completed</option>
            </select>
          </div>
          {prospects.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No prospects imported yet. Use the CSV importer above.
            </div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Email</th>
                  <th className="px-4 py-2.5 font-medium">Company</th>
                  <th className="px-4 py-2.5 font-medium">Step</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Classification</th>
                  <th className="px-4 py-2.5 font-medium text-right">Test</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {prospects
                  .filter((p) => {
                    if (prospectStatusFilter && p.status !== prospectStatusFilter) return false;
                    if (!prospectSearch.trim()) return true;
                    const q = prospectSearch.toLowerCase();
                    return (
                      p.email.toLowerCase().includes(q) ||
                      `${p.firstName} ${p.lastName}`.toLowerCase().includes(q) ||
                      (p.company || '').toLowerCase().includes(q)
                    );
                  })
                  .map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {p.firstName} {p.lastName}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{p.email}</td>
                    <td className="px-4 py-2.5 text-slate-600">{p.company || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{p.currentStep}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          p.status === 'replied'
                            ? 'bg-indigo-100 text-indigo-700'
                            : p.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs font-semibold text-slate-700">
                      {p.replyClassification || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {p.status !== 'replied' && p.currentStep > 0 && (
                        <button
                          onClick={() => setReplyTarget(p)}
                          className="text-xs font-medium text-indigo-600 hover:underline"
                        >
                          Simulate Reply
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'sent' && (
        <div className="space-y-3">
          {sentMessages.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              No emails sent yet. Activate the campaign and wait a few seconds for the worker.
            </div>
          ) : (
            sentMessages.map((m) => (
              <div key={m._id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <div className="text-sm font-semibold text-slate-900">
                    Step {m.stepNumber} → {m.toEmail}
                  </div>
                  <div className="flex items-center gap-2">
                    {m.dryRun && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                        DRY_RUN
                      </span>
                    )}
                    <span className="text-xs text-slate-400">
                      {new Date(m.sentAt).toLocaleString()}
                    </span>
                  </div>
                </div>
                <div className="text-sm font-medium text-slate-800">{m.subject}</div>
                <div className="text-xs text-slate-600 mt-1 whitespace-pre-line">{m.body}</div>
                <div className="text-[11px] text-slate-400 mt-2 font-mono">
                  msgId: {m.providerMessageId} · threadId: {m.providerThreadId}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'steps' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              {previewVars
                ? `Previewing with ${prospects[0]?.email || 'sample prospect (Aisha Khan / Northwind Labs)'}`
                : 'Showing raw template variables'}
            </span>
            <button
              type="button"
              onClick={() => setPreviewVars((v) => !v)}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              {previewVars ? 'Show Raw Templates' : 'Preview Rendered'}
            </button>
          </div>
          {campaign.steps.map((s) => {
            const sample = prospects[0] || {
              firstName: 'Aisha',
              lastName: 'Khan',
              email: 'aisha@northwind.example',
              company: 'Northwind Labs',
              title: 'Head of Growth',
            };
            const render = (txt: string) =>
              previewVars
                ? txt
                    .replace(/\{\{\s*firstName\s*\}\}/g, sample.firstName || '')
                    .replace(/\{\{\s*lastName\s*\}\}/g, sample.lastName || '')
                    .replace(/\{\{\s*email\s*\}\}/g, sample.email || '')
                    .replace(/\{\{\s*company\s*\}\}/g, sample.company || '')
                    .replace(/\{\{\s*title\s*\}\}/g, sample.title || '')
                : txt;

            return (
              <div key={s.stepNumber} className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                  <span>Step {s.stepNumber}</span>
                  <span>Delay: {s.delayMinutes} min</span>
                </div>
                <div className="text-sm font-medium text-slate-900">{render(s.subject)}</div>
                <div className="text-xs text-slate-600 mt-1 whitespace-pre-line">{render(s.body)}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Simulate Reply Modal */}
      {replyTarget && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSimulateReply}
            className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">
              Simulate Reply from {replyTarget.email}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {REPLY_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setReplyBody(preset.text)}
                  className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <textarea
              rows={4}
              required
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={simulating}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                {simulating ? 'Sending...' : 'Trigger Webhook'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
