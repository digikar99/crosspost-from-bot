import { context, reddit, redis } from '@devvit/web/server';

const SOURCES = ['source_one', 'source_two'];
const SEEN_KEY = 'crosspost:seen';
const PENDING_KEY = 'crosspost:pending';

export interface Candidate {
  id: string;
  fullname: string;
  subreddit: string;
  author: string;
  title: string;
  score: number;
  permalink: string;
}

export async function getNextCandidate(): Promise<Candidate | null> {
  const seen = new Set(await redis.hKeys(SEEN_KEY));

  for (const sub of SOURCES) {
    const listing = await reddit.getNewPosts({ subredditName: sub, limit: 25 }).all();
    for (const post of listing) {
      if (seen.has(post.id)) continue;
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

export async function applyDecision(decision: 'approve' | 'reject' | 'skip'): Promise<string> {
  const raw = await redis.get(PENDING_KEY);
  if (!raw) return 'No pending candidate.';

  const candidate = JSON.parse(raw) as Candidate;
  await redis.del(PENDING_KEY);

  if (decision === 'skip') return `Skipped ${candidate.id}.`;

  if (decision === 'approve') {
    const targetSub = context.subredditName;
    if (!targetSub) return 'Missing target subreddit context.';
    await reddit.submitCrosspost({
      subredditName: targetSub,
      postId: candidate.fullname,
      title: candidate.title,
    });
  }

  await redis.hSet(SEEN_KEY, { [candidate.id]: decision });
  return decision === 'approve'
    ? `Crossposted ${candidate.id} to r/${context.subredditName}.`
    : `Rejected ${candidate.id}.`;
}
