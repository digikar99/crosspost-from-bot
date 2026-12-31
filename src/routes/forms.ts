import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { applyDecision } from '../core/crosspost.js';

export const forms = new Hono();

forms.post('/crosspost-submit', async (c) => {
  const body = await c.req.json<{ decision?: string[]; flairId?: string[] }>();
  const decision = body.decision?.[0] === 'approve' ? 'approve' : 'reject';
  const flairId = body.flairId?.[0] || undefined;

  const message = await applyDecision(decision, flairId);
  return c.json<UiResponse>({ showToast: message });
});
