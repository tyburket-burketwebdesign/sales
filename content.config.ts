import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// Every blog post is one .md or .mdx file in src/content/blog.
// The file name becomes the URL: src/content/blog/paver-sealing-cost.mdx -> /paver-sealing-cost/
export const categories = [
  'Driveways',
  'Pool decks',
  'Patios',
  'Walkways',
  'Repairs',
  'Cleaning and sealing',
  'Costs and planning',
  'Local guides',
] as const;

const blog = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/blog' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      description: z.string().max(170, 'Keep the description under 170 characters for Google.'),
      date: z.coerce.date(),
      updated: z.coerce.date().optional(),
      category: z.enum(categories),
      service: z.enum([
        'paver-driveways',
        'paver-pool-decks',
        'backyard-pavers-patios',
        'paver-walkways',
        'pressure-washing-and-sealing',
        'paver-repairs-and-installation',
      ]).optional(),
      city: z.string().optional(),
      hero: image().optional(),
      heroAlt: z.string().optional(),
      summary: z.array(z.string()).optional(),           // "Quick answer" bullets at the top
      faqs: z.array(z.object({ q: z.string(), a: z.string() })).optional(), // Shown at the bottom + FAQ schema
      draft: z.boolean().default(false),
    }),
});

export const collections = { blog };
