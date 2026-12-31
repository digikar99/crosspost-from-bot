import { Hono } from 'hono';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import { getNextCandidate, listTargetFlairs, applyDecision } from '../core/crosspost';

export const scheduler = new Hono();

const LAST_RUN_KEY = 'auto_crosspost_last_run';

scheduler.post('/auto-crosspost', async (c) => {
    await c.req.json<TaskRequest>();

    const hours = Number(await settings.get('autoCrosspostHours') ?? 6);
    if (hours <= 0) return c.json<TaskResponse>({ status: 'ok' }, 200);

    const lastRun = Number(await redis.get(LAST_RUN_KEY) ?? 0);
    if (Date.now() - lastRun < hours * 3600_000) {
        return c.json<TaskResponse>({ status: 'ok' }, 200);
    }

    await redis.set(LAST_RUN_KEY, String(Date.now()));

    const flairs = await listTargetFlairs();
    const unverified = flairs.find(
        (f) => f.text.trim().toLowerCase() === 'unverified'
    );

    // Process up to N per run to avoid timeouts
    const MAX_PER_RUN = 5;
    for (let i = 0; i < MAX_PER_RUN; i++) {
        const candidate = await getNextCandidate();
        if (!candidate) break;

        const result = await applyDecision('approve', unverified?.id);
        console.log(`[auto-crosspost] ${result}`);
    }

    return c.json<TaskResponse>({ status: 'ok' }, 200);
});
