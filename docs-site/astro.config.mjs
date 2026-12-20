// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// https://astro.build/config
export default defineConfig({
  site: 'https://brimell.github.io',
  base: '/learnharness-mastery-atlas',
  integrations: [
    starlight({
      title: 'Mastery Atlas',
      description: 'Understand what you know, how well it lasts, and what to learn next.',
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/brimell/learnharness-mastery-atlas' }],
      sidebar: [
        { label: 'Getting started', items: [{ slug: 'getting-started/introduction' }, { slug: 'getting-started/installation' }, { slug: 'getting-started/configuration' }] },
        { label: 'User guide', items: [{ autogenerate: { directory: 'user-guide' } }] },
        { label: 'Methodology', items: [{ autogenerate: { directory: 'methodology' } }] },
        { label: 'Development', items: [{ autogenerate: { directory: 'development' } }] },
        { label: 'Architecture decisions', items: [{ autogenerate: { directory: 'architecture/decisions' } }] },
        { label: 'Project', items: [{ slug: 'project/roadmap' }, { slug: 'project/changelog' }] },
        { label: 'Privacy & security', items: [{ slug: 'security/privacy' }] },
      ],
    }),
  ],
});
