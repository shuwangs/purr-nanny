import type { Card } from '../types/care';

export const cardViews = {
  get_today: { title: 'Today’s care', path: '/apps/today.html' },
  get_vet_summary: {
    title: 'Veterinary summary',
    path: '/apps/vet-summary.html',
  },
} satisfies Record<Card['tool'], { title: string; path: string }>;
