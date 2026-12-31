import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { applyDecision } from '../core/crosspost.js';

export const forms = new Hono();

forms.post('/crosspost-submit', async (c) => {
  const body = await c.req.json<{ decision?: string[] }>();
  const decision = body.decision?.[0] === 'approve' ? 'approve' : 'reject';
  const message = await applyDecision(decision);
  return c.json<UiResponse>({ showToast: message });
});
