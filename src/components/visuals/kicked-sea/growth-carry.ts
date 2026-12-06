import { mix, smooth } from '../../../lib/animation';
import type { Box, Point } from './drawing';

export function growthCeilingDraw(time: number): number {
  return smooth(time, 81500, 82100);
}

/** Carry every growth ordinate, including the ceiling g=n, towards the
 * first shortfall bar by the same order-preserving affine map. */
export function growthCarryPoint(plot: Box, time: number, n: number, growth: number, shortfall: number): Point {
  const carry = smooth(time, 86500, 88600);

  return {
    x: plot.x + plot.w * mix(n / 64, 1 / 8, carry),
    y: plot.y + plot.h * (1 - mix(growth / 64, shortfall, carry)),
  };
}
