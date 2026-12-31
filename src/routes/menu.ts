import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { getNextCandidate, listTargetFlairs } from '../core/crosspost.js';

export const menu = new Hono();

menu.post('/review-crossposts', async (c) => {

  console.time('review-total');

  const [candidate, flairs] = await Promise.all([
    (async () => {
      console.time('getNextCandidate');
      const res = await getNextCandidate();
      console.timeEnd('getNextCandidate');
      return res;
    })(),
    (async () => {
      console.time('listTargetFlairs');
      const res = await listTargetFlairs();
      console.timeEnd('listTargetFlairs');
      return res;
    })(),
  ]);

  console.timeEnd('review-total');

  if (!candidate) {
    return c.json<UiResponse>({ showToast: 'No new crosspost candidates.' });
  }

  return c.json<UiResponse>({
    showForm: {
      name: 'crosspostForm',
      form: {
        title: `r/${candidate.subreddit} (${candidate.score} pts)`,
        acceptLabel: 'Submit',
        fields: [
          {
            type: 'paragraph',
            name: 'summary',
            label: `${candidate.title} — u/${candidate.author}`,
            defaultValue: `https://reddit.com${candidate.permalink}`,
            disabled: true,
          },
          {
            type: 'select',
            name: 'decision',
            label: 'Decision',
            options: [
              { label: 'Open original post', value: 'open' },
              { label: 'Approve & crosspost', value: 'approve' },
              { label: 'Reject', value: 'reject' },
              { label: 'Skip (already added)', value: 'skip' },
            ],
            defaultValue: ['open'],
            required: true,
          },
          {
            type: 'select',
            name: 'flairId',
            label: 'Flair (optional)',
            options: [{ label: 'No flair', value: '' }, ...flairs],
            defaultValue: [''],
          },
        ],
      },
    },
  });
});
