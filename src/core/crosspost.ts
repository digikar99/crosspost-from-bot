import { context, reddit, redis, settings } from '@devvit/web/server';

const PENDING_KEY = 'crosspost:pending';
const SEEN_KEY = 'crosspost:seen';

async function getConfig() {
  const rawSources = (await settings.get<string>('sourceSubreddits')) ?? '';
  const sources = rawSources
    .split(',')
    .map((s) => s.trim().replace(/^r\//, ''))
    .filter(Boolean);

  const sourcePostLimit = Number(await settings.get<number>('sourcePostLimit')) || 25;
  const targetCheckLimit = Number(await settings.get<number>('targetCheckLimit')) || 100;

  const rawSince = (await settings.get<string>('sinceDate'))?.trim() ?? '';
  const parsedSince = rawSince ? Date.parse(rawSince) : NaN;
  const sinceTimestamp = Number.isNaN(parsedSince) ? 0 : parsedSince;

  return { sources, sourcePostLimit, targetCheckLimit, sinceTimestamp };
}

export interface Candidate {
  id: string;
  fullname: string;
  subreddit: string;
  author: string;
  title: string;
  score: number;
  permalink: string;
}

async function getAlreadyCrosspostedIds(targetSub: string, limit: number): Promise<Set<string>> {
  const seen = new Set<string>();
  const targetPosts = await reddit.getNewPosts({ subredditName: targetSub, limit }).all();
  for (const post of targetPosts) {
    const parent = (post as { crosspostParentId?: string }).crosspostParentId;
    if (parent) seen.add(parent.replace(/^t3_/, ''));
  }
  return seen;
}

export async function getNextCandidate(): Promise<Candidate | null> {
  const { sources, sourcePostLimit, targetCheckLimit, sinceTimestamp } = await getConfig();
  const targetSub = context.subredditName;
  const seen = new Set(await redis.hKeys(SEEN_KEY));
  const alreadyPosted = targetSub
    ? await getAlreadyCrosspostedIds(targetSub, targetCheckLimit)
    : new Set<string>();

  for (const sub of sources) {
    const listing = await reddit.getNewPosts({ subredditName: sub, limit: sourcePostLimit }).all();
    for (const post of [...listing].reverse()) {
      if (sinceTimestamp && post.createdAt.getTime() < sinceTimestamp) continue;
      if (seen.has(post.id) || alreadyPosted.has(post.id)) continue;
      const candidate: Candidate = {
        id: post.id,
        fullname: post.id.startsWith('t3_') ? post.id : `t3_${post.id}`,
        subreddit: sub,
        author: post.authorName ?? 'unknown',
        title: post.title,
        score: post.score,
        permalink: post.permalink,
      };
      await redis.set(PENDING_KEY, JSON.stringify(candidate));
      return candidate;
    }
  }
  return null;
}

export async function applyDecision(
  decision: 'approve' | 'reject' | 'skip',
  flairId?: string
): Promise<string> {
  const raw = await redis.get(PENDING_KEY);
  if (!raw) return 'No pending candidate.';

  const candidate = JSON.parse(raw) as Candidate;
  await redis.del(PENDING_KEY);

  if (decision === 'reject') {
    await redis.hSet(SEEN_KEY, { [candidate.id]: 'reject' });
    return `Rejected ${candidate.id}.`;
  }

  if (decision === 'skip') {
    await redis.hSet(SEEN_KEY, { [candidate.id]: 'skip' });
    return `Skipped ${candidate.id} (marked as already added).`;
  }

  const targetSub = context.subredditName;
  if (!targetSub) return 'Missing target subreddit context.';

  const submitted = await reddit.submitCrosspost({
    subredditName: targetSub,
    postId: candidate.fullname,
    title: candidate.title,
  });

  if (flairId) {
    const postId = submitted.id.startsWith('t3_') ? submitted.id : `t3_${submitted.id}`;
    await reddit.setPostFlair({
      subredditName: targetSub,
      postId,
      flairTemplateId: flairId,
    });
  }

  await redis.hSet(SEEN_KEY, { [candidate.id]: 'approve' });
  return `Crossposted ${candidate.id} to r/${targetSub}.`;
}

export async function listTargetFlairs(): Promise<{ label: string; value: string }[]> {
  const targetSub = context.subredditName;
  if (!targetSub) return [];

  const templates = await reddit.getPostFlairTemplates(targetSub);
  return templates.map((t) => ({
    label: t.text,
    value: t.id,
  }));
}
