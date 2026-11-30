import { env } from '../config/env.js';
import type { ReplyClassification } from '../models/Prospect.js';

export interface ClassificationResult {
  classification: ReplyClassification;
  source: 'rule' | 'openai' | 'fallback';
}

const OOO_PATTERNS = [
  /\bout of (the )?office\b/i,
  /\booo\b/i,
  /\bauto[- ]?reply\b/i,
  /\bautomatic reply\b/i,
  /\blimited access to email\b/i,
  /\bon vacation\b/i,
  /\bon leave\b/i,
  /\baway from (my )?desk\b/i,
  /\bwill return on\b/i,
  /\buntil [a-z]+ \d+/i,
];

const NOT_INTERESTED_PATTERNS = [
  /\bnot interested\b/i,
  /\bno thanks\b/i,
  /\bno, thank you\b/i,
  /\bremove me\b/i,
  /\bunsubscribe\b/i,
  /\bstop emailing\b/i,
  /\btake me off\b/i,
  /\bdo not contact\b/i,
  /\bdon't contact\b/i,
  /\bnot a fit\b/i,
  /\bpass for now\b/i,
];

const INTERESTED_PATTERNS = [
  /\bsounds good\b/i,
  /\binterested\b/i,
  /\bquick call\b/i,
  /\bchat\b/i,
  /\bschedule\b/i,
  /\bcalendar\b/i,
  /\bnext (monday|tuesday|wednesday|thursday|friday|week)\b/i,
  /\bthis (monday|tuesday|wednesday|thursday|friday|week)\b/i,
  /\bsend (more )?info\b/i,
  /\bpricing\b/i,
  /\bdemo\b/i,
  /\blet'?s talk\b/i,
  /\bcan we talk\b/i,
  /\bopen to\b/i,
  /\byes\b/i,
];

export function classifyReplyRuleBased(text: string): ReplyClassification {
  const normalized = (text || '').trim();
  if (!normalized) return 'OTHER';

  if (OOO_PATTERNS.some((re) => re.test(normalized))) {
    return 'OOO_AUTOMATED';
  }
  if (NOT_INTERESTED_PATTERNS.some((re) => re.test(normalized))) {
    return 'NOT_INTERESTED';
  }
  if (INTERESTED_PATTERNS.some((re) => re.test(normalized))) {
    return 'INTERESTED';
  }
  return 'OTHER';
}

const VALID_LABELS = new Set<ReplyClassification>([
  'INTERESTED',
  'NOT_INTERESTED',
  'OOO_AUTOMATED',
  'OTHER',
]);

export async function classifyReply(text: string): Promise<ClassificationResult> {
  if (!env.openaiApiKey) {
    return {
      classification: classifyReplyRuleBased(text),
      source: 'rule',
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: env.openaiModel,
        temperature: 0,
        max_tokens: 20,
        messages: [
          {
            role: 'system',
            content:
              'Classify the email reply into exactly one of: INTERESTED, NOT_INTERESTED, OOO_AUTOMATED, OTHER. Return only the label.',
          },
          {
            role: 'user',
            content: text.slice(0, 2000),
          },
        ],
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`OpenAI HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawLabel = (data.choices?.[0]?.message?.content || '').trim().toUpperCase() as ReplyClassification;

    if (VALID_LABELS.has(rawLabel)) {
      return { classification: rawLabel, source: 'openai' };
    }

    return {
      classification: classifyReplyRuleBased(text),
      source: 'fallback',
    };
  } catch {
    return {
      classification: classifyReplyRuleBased(text),
      source: 'fallback',
    };
  }
}
