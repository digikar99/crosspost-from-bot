import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import type { UiResponse } from '@devvit/web/shared';
import { applyDecision, type Candidate } from '../core/crosspost.js';

export const forms = new Hono();

forms.post('/crosspost-submit', async (c) => {
  const body = await c.req.json<{ decision?: string[]; flairId?: string[] }>();
  const choice = body.decision?.[0];

  if (choice === 'open') {
    const raw = await redis.get('crosspost:pending');
    if (!raw) return c.json<UiResponse>({ showToast: 'No pending candidate.' });
    const candidate = JSON.parse(raw) as Candidate;
    return c.json<UiResponse>({ navigateTo: `https://reddit.com${candidate.permalink}` });
  }

  let decision: 'approve' | 'skip' | 'reject' = 'reject';
  if (choice === 'approve' || choice === 'skip') {
      decision = choice;
  }
  const flairId = body.flairId?.[0] || undefined;

  const message = await applyDecision(decision, flairId);
  return c.json<UiResponse>({ showToast: message });
});
