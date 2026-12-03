import type { ImageMetadata } from 'astro';

const files = import.meta.glob<{ default: ImageMetadata }>('../assets/img/*.{png,jpg,jpeg,webp}', { eager: true });
const swatchFiles = import.meta.glob<{ default: ImageMetadata }>('../assets/swatches/*.png', { eager: true });

function byName(map: Record<string, { default: ImageMetadata }>) {
  const out: Record<string, ImageMetadata> = {};
  for (const [path, mod] of Object.entries(map)) {
    const name = path.split('/').pop()!.replace(/\.[^.]+$/, '');
    out[name] = mod.default;
  }
  return out;
}

export const img = byName(files);
export const swatchImg = byName(swatchFiles);

export function image(name: string): ImageMetadata {
  const found = img[name];
  if (!found) throw new Error(`Image "${name}" not found in src/assets/img`);
  return found;
}
