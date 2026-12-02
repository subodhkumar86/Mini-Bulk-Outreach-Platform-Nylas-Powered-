'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface ReplyItem {
  _id: string;
  fromEmail: string;
  fromName?: string;
  subject: string;
  body: string;
  classification: 'INTERESTED' | 'NOT_INTERESTED' | 'OOO_AUTOMATED' | 'OTHER';
  classificationSource: string;
  matchedStepNumber?: number;
  receivedAt: string;
  campaignId?: { name: string };
}

const BADGE_STYLES: Record<string, string> = {
  INTERESTED: 'bg-emerald-100 text-emerald-800',
  NOT_INTERESTED: 'bg-red-100 text-red-800',
  OOO_AUTOMATED: 'bg-amber-100 text-amber-800',
  OTHER: 'bg-slate-100 text-slate-700',
};

const CLASSIFICATIONS = ['', 'INTERESTED', 'NOT_INTERESTED', 'OOO_AUTOMATED', 'OTHER'];

export default function InboxPage() {
  const [replies, setReplies] = useState<ReplyItem[]>([]);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');

  const load = async (classification = '') => {
    const query = classification ? `?classification=${classification}` : '';
    const data = await apiFetch<{ replies: ReplyItem[] }>(`/api/inbox${query}`);
    setReplies(data.replies);
  };

  useEffect(() => {
    load(filter);
  }, [filter]);

  const filtered = replies.filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.fromEmail.toLowerCase().includes(q) ||
      r.subject.toLowerCase().includes(q) ||
      r.body.toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    const escape = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
    const header = 'fromEmail,campaign,step,classification,subject,body,receivedAt';
    const rows = filtered.map((r) =>
      [
        escape(r.fromEmail),
        escape(r.campaignId?.name || ''),
        String(r.matchedStepNumber ?? ''),
        r.classification,
        escape(r.subject),
        escape(r.body),
        new Date(r.receivedAt).toISOString(),
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'outreach-replies.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Inbox</h1>
          <p className="text-sm text-slate-500">Matched campaign replies and classifications</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sender or content..."
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white w-64"
          />
          <button
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white hover:bg-slate-50 disabled:opacity-50"
          >
            Export CSV
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-5">
        {CLASSIFICATIONS.map((c) => (
          <button
            key={c || 'all'}
            onClick={() => setFilter(c)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              filter === c
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {c || 'All Replies'}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            No matched replies found.
          </div>
        ) : (
          filtered.map((r) => (
            <div key={r._id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div>
                  <span className="font-semibold text-slate-900">
                    {r.fromName ? `${r.fromName} <${r.fromEmail}>` : r.fromEmail}
                  </span>
                  <span className="text-xs text-slate-500 ml-3">
                    Campaign: {r.campaignId?.name || '—'} · Step {r.matchedStepNumber ?? '—'}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    BADGE_STYLES[r.classification] || BADGE_STYLES.OTHER
                  }`}
                >
                  {r.classification}
                </span>
              </div>
              <div className="text-sm font-medium text-slate-800 mb-1">{r.subject}</div>
              <p className="text-sm text-slate-600 whitespace-pre-line">{r.body}</p>
              <div className="text-xs text-slate-400 mt-2">
                Received {new Date(r.receivedAt).toLocaleString()} · Classifier: {r.classificationSource}
              </div>
            </div>
          ))
        )}
      </div>
    </AppShell>
  );
}
