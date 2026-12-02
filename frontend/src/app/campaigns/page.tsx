'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface StepDraft {
  stepNumber: number;
  delayMinutes: number;
  subject: string;
  body: string;
}

interface MailboxOption {
  _id: string;
  email: string;
  status: string;
}

interface CampaignItem {
  _id: string;
  name: string;
  status: string;
  steps: StepDraft[];
  mailboxId?: { email: string; status: string };
  stats?: { total: number; replied: number; active: number };
}

const DEMO_STEPS: StepDraft[] = [
  {
    stepNumber: 1,
    delayMinutes: 0,
    subject: '{{firstName}}, quick idea for {{company}}',
    body: 'Hi {{firstName}},\n\nI noticed {{company}} and thought a short note might be useful.\n\nWe help teams book more qualified conversations with less manual follow-up.\n\nOpen to a 15-min chat this week?\n\nBest,\nOperator',
  },
  {
    stepNumber: 2,
    delayMinutes: 5,
    subject: 'Re: {{firstName}}, quick idea for {{company}}',
    body: 'Hi {{firstName}},\n\nJust bumping this in case it got buried.\n\nHappy to share a short example relevant to {{company}} if useful.\n\nBest,\nOperator',
  },
  {
    stepNumber: 3,
    delayMinutes: 5,
    subject: 'Should I close the loop, {{firstName}}?',
    body: "Hi {{firstName}},\n\nI'll close the loop here unless this is still relevant for {{company}}.\n\nThanks,\nOperator",
  },
];

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [mailboxes, setMailboxes] = useState<MailboxOption[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [mailboxId, setMailboxId] = useState('');
  const [steps, setSteps] = useState<StepDraft[]>([
    { stepNumber: 1, delayMinutes: 0, subject: '', body: '' },
    { stepNumber: 2, delayMinutes: 5, subject: '', body: '' },
  ]);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const [cData, mData] = await Promise.all([
        apiFetch<{ campaigns: CampaignItem[] }>('/api/campaigns'),
        apiFetch<{ mailboxes: MailboxOption[] }>('/api/mailboxes'),
      ]);
      setCampaigns(cData.campaigns);
      const connected = mData.mailboxes.filter((m) => m.status === 'connected');
      setMailboxes(connected);
      if (connected.length > 0 && !mailboxId) {
        setMailboxId(connected[0]._id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load campaigns');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleLoadDemo = () => {
    setName('Demo Outreach — 3-Step Sequence');
    setSteps(DEMO_STEPS);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/campaigns', {
        method: 'POST',
        body: JSON.stringify({ name, mailboxId, steps }),
      });
      setShowCreate(false);
      setName('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create campaign');
    }
  };

  const handleDelete = async (id: string) => {
    setError('');
    try {
      await apiFetch(`/api/campaigns/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete campaign');
    }
  };

  return (
    <AppShell>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Campaigns</h1>
          <p className="text-sm text-slate-500">Create and manage multi-step email sequences</p>
        </div>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
        >
          {showCreate ? 'Close' : '+ New Campaign'}
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-xl p-6 mb-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Create Campaign</h2>
            <button
              type="button"
              onClick={handleLoadDemo}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Load Demo 3-Step Sequence
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Campaign Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Q4 Founder Outreach"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sender Mailbox</label>
              {mailboxes.length === 0 ? (
                <div className="px-3 py-2 border border-amber-200 bg-amber-50 rounded-lg text-xs text-amber-800">
                  No connected mailbox found.{' '}
                  <Link href="/mailboxes" className="underline font-semibold">
                    Connect one first →
                  </Link>
                </div>
              ) : (
                <select
                  required
                  value={mailboxId}
                  onChange={(e) => setMailboxId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  <option value="">Select connected mailbox...</option>
                  {mailboxes.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.email}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">
                Sequence Steps (supports {'{{firstName}}'}, {'{{lastName}}'}, {'{{company}}'}, {'{{title}}'})
              </span>
              <button
                type="button"
                onClick={() =>
                  setSteps([
                    ...steps,
                    { stepNumber: steps.length + 1, delayMinutes: 5, subject: '', body: '' },
                  ])
                }
                className="text-xs text-indigo-600 font-medium hover:underline"
              >
                + Add Step
              </button>
            </div>
            {steps.map((step, idx) => (
              <div key={idx} className="p-4 border border-slate-200 rounded-lg bg-slate-50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Step {idx + 1}</span>
                  <div className="flex items-center gap-3">
                    <label className="text-xs text-slate-600 flex items-center gap-1">
                      Delay (mins):
                      <input
                        type="number"
                        min={0}
                        value={step.delayMinutes}
                        onChange={(e) => {
                          const next = [...steps];
                          next[idx] = { ...step, delayMinutes: Number(e.target.value) };
                          setSteps(next);
                        }}
                        className="w-20 px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                      />
                    </label>
                    {steps.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setSteps(steps.filter((_, i) => i !== idx))}
                        className="text-xs text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Subject"
                  value={step.subject}
                  onChange={(e) => {
                    const next = [...steps];
                    next[idx] = { ...step, subject: e.target.value };
                    setSteps(next);
                  }}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm bg-white"
                />
                <textarea
                  required
                  rows={3}
                  placeholder="Email body"
                  value={step.body}
                  onChange={(e) => {
                    const next = [...steps];
                    next[idx] = { ...step, body: e.target.value };
                    setSteps(next);
                  }}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm bg-white"
                />
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            Create Campaign
          </button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {campaigns.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No campaigns yet. Create one to import prospects and launch outreach.
          </div>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Campaign</th>
                <th className="px-4 py-3 font-medium">Mailbox</th>
                <th className="px-4 py-3 font-medium">Steps</th>
                <th className="px-4 py-3 font-medium">Prospects</th>
                <th className="px-4 py-3 font-medium">Replied</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {campaigns.map((c) => (
                <tr key={c._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                  <td className="px-4 py-3 text-slate-600">{c.mailboxId?.email || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{c.steps.length}</td>
                  <td className="px-4 py-3 text-slate-600">{c.stats?.total ?? 0}</td>
                  <td className="px-4 py-3 text-slate-600">{c.stats?.replied ?? 0}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        c.status === 'active'
                          ? 'bg-emerald-100 text-emerald-700'
                          : c.status === 'paused'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-3">
                    <Link
                      href={`/campaigns/${c._id}`}
                      className="text-indigo-600 hover:underline font-medium text-xs"
                    >
                      Manage →
                    </Link>
                    {c.status !== 'active' && (
                      <button
                        onClick={() => handleDelete(c._id)}
                        className="text-slate-400 hover:text-red-600 text-xs font-medium"
                      >
                        Delete
                      </button>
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
