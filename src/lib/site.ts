export const origin = 'https://uruk.page';

export function canonical(path: string): string {
  const { pathname } = new URL(path, origin);

  return origin + pathname.replace(/\/*$/, '/');
}

export const staticPages = [
  {
    path: '/',
    slug: 'home',
    schema: 'WebPage',
    headline: 'AI mathematics claims in plain words',
    title: 'Uruk · AI mathematics claims in plain words',
    description: 'Mathematics papers produced by AI models, explained in plain words. Each page sets out what the paper claims and what mathematicians have checked.',
  },
  {
    path: '/results/',
    slug: 'results',
    schema: 'CollectionPage',
    headline: 'All results',
    title: 'All results · AI mathematics papers explained · Uruk',
    description: 'Browse mathematics papers written by AI models. Find a problem by topic, watch its short film and see what mathematicians have checked.',
  },
  {
    path: '/about/',
    slug: 'about',
    schema: 'AboutPage',
    headline: 'What is Uruk?',
    title: 'About Uruk · A visual guide to AI mathematics papers',
    description: 'Learn who Uruk is for, where the mathematics papers come from and why this open-source guide takes its name from an ancient city.',
  },
  {
    path: '/how-we-check/',
    slug: 'how-we-check',
    schema: 'WebPage',
    headline: 'How do we know if a proof has been checked?',
    title: 'How we check AI mathematics proofs · Uruk',
    description: 'How Uruk looks for public reviews by mathematicians, assigns a dated label to each proof claim and distinguishes an expert check from a computer test.',
  },
] as const;

export function resultTitle(topic: string, family: string): string {
  const suffix = ` — Trench ${family} · Uruk`;
  const options = [
    `${topic} Explained${suffix}`,
    topic + suffix,
    `${topic} · ${family} · Uruk`,
    `${topic} · Uruk`,
    topic,
  ];
  const title = options.find((candidate) => candidate.length <= 60);

  if (title) return title;

  const end = `… · ${family} · Uruk`;
  const space = topic.lastIndexOf(' ', 60 - end.length);

  if (space < 1) return `Mathematics explained${suffix}`;

  return topic.slice(0, space).replace(/\s+(and|in|of|on|for|the|a|an|with|to)$/i, '') + end;
}
