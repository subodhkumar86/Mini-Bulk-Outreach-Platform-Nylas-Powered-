import crypto from 'crypto';
import { env } from '../config/env.js';

export class NylasSendError extends Error {
  public readonly transient: boolean;
  public readonly statusCode?: number;

  constructor(message: string, transient: boolean, statusCode?: number) {
    super(message);
    this.name = 'NylasSendError';
    this.transient = transient;
    this.statusCode = statusCode;
  }
}

export interface SendEmailInput {
  grantId: string;
  toEmail: string;
  toName?: string;
  subject: string;
  body: string;
  replyToMessageId?: string;
}

export interface SendEmailResult {
  messageId: string;
  threadId: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function textToHtml(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, '<br>');
}

export function isNylasConfigured(): boolean {
  return Boolean(env.nylasApiKey && env.nylasClientId);
}

export function getNylasAuthUrl(state: string): string {
  if (!env.nylasClientId) {
    throw new Error('NYLAS_CLIENT_ID is not configured');
  }
  const params = new URLSearchParams({
    client_id: env.nylasClientId,
    redirect_uri: env.nylasRedirectUri,
    response_type: 'code',
    access_type: 'offline',
    state,
  });
  return `${env.nylasApiUri}/v3/connect/auth?${params.toString()}`;
}

export async function exchangeCodeForGrant(code: string): Promise<{
  grantId: string;
  email: string;
  provider: string;
}> {
  if (!env.nylasClientId || !env.nylasApiKey) {
    throw new Error('Nylas credentials (NYLAS_CLIENT_ID / NYLAS_API_KEY) are not configured');
  }

  const response = await fetch(`${env.nylasApiUri}/v3/connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env.nylasClientId,
      client_secret: env.nylasClientSecret || env.nylasApiKey,
      redirect_uri: env.nylasRedirectUri,
      code,
      grant_type: 'authorization_code',
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Nylas token exchange failed (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as {
    grant_id: string;
    email?: string;
    provider?: string;
  };

  if (!data.grant_id) {
    throw new Error('Nylas token response missing grant_id');
  }

  let email = data.email;
  let provider = data.provider || 'nylas';

  // Fetch grant details if email was not included in token response
  if (!email) {
    const grantRes = await fetch(`${env.nylasApiUri}/v3/grants/${data.grant_id}`, {
      headers: { Authorization: `Bearer ${env.nylasApiKey}` },
    });
    if (grantRes.ok) {
      const grantData = (await grantRes.json()) as {
        data?: { email?: string; provider?: string };
      };
      email = grantData.data?.email;
      provider = grantData.data?.provider || provider;
    }
  }

  if (!email) {
    throw new Error('Could not determine email address for Nylas grant');
  }

  return {
    grantId: data.grant_id,
    email: email.toLowerCase(),
    provider,
  };
}

export async function revokeNylasGrant(grantId: string): Promise<void> {
  if (!env.nylasApiKey || grantId.startsWith('demo_')) return;
  try {
    await fetch(`${env.nylasApiUri}/v3/grants/${encodeURIComponent(grantId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${env.nylasApiKey}` },
    });
  } catch {
    // Best effort on disconnect
  }
}

export async function sendNylasEmail(input: SendEmailInput): Promise<SendEmailResult> {
  if (!env.nylasApiKey) {
    throw new NylasSendError('NYLAS_API_KEY is not configured', false, 400);
  }

  const payload: Record<string, unknown> = {
    to: [{ email: input.toEmail, name: input.toName || input.toEmail }],
    subject: input.subject,
    body: textToHtml(input.body),
  };

  if (input.replyToMessageId) {
    payload.reply_to_message_id = input.replyToMessageId;
  }

  let response: Response;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    response = await fetch(
      `${env.nylasApiUri}/v3/grants/${encodeURIComponent(input.grantId)}/messages/send`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.nylasApiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error calling Nylas';
    throw new NylasSendError(msg, true);
  }

  if (!response.ok) {
    const errBody = await response.text();
    const isTransient = response.status === 429 || response.status >= 500;
    throw new NylasSendError(
      `Nylas send failed (${response.status}): ${errBody}`,
      isTransient,
      response.status
    );
  }

  const data = (await response.json()) as {
    data?: { id?: string; thread_id?: string };
  };

  const messageId = data.data?.id;
  const threadId = data.data?.thread_id || messageId;

  if (!messageId) {
    throw new NylasSendError('Nylas send response missing message id', true, response.status);
  }

  return {
    messageId,
    threadId: threadId!,
  };
}

export function verifyNylasWebhookSignature(rawBody: Buffer | string, signature?: string): boolean {
  if (!env.nylasWebhookSecret) {
    return true;
  }
  if (!signature) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', env.nylasWebhookSecret)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');

  if (sigBuf.length !== expBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuf, expBuf);
}
