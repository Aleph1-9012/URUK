import { join } from 'node:path';

export const plateBox = { x: 612, y: 119, width: 510, height: 426 };
export const socialPlateDirectory = join(process.cwd(), 'src/assets/social-plates');

export function socialPlatePath(family: string) {
  return join(socialPlateDirectory, family + '.webp');
}
