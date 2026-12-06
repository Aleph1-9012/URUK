import { mix, smooth } from '../../../lib/animation';
import { PHONE_STAGE_WIDTH } from '../../plate/frame';
import type { Box } from './drawing';

export type Layout = {
  width: number;
  height: number;
  tall: boolean;
  map: Box;
  dial: Box;
  chart: Box;
  cards: Box;
  pendulum: Box;
  note: Box;
};

export function filmLayout(width: number, height: number, time: number): Layout {
  const tall = width < PHONE_STAGE_WIDTH;

  if (!tall) {
    const side = Math.min(width * .43, height * .73);
    const map = { x: width * .047, y: height * .052, w: side, h: side };
    const right = width * .52;
    const rightWidth = width * .445;
    const cardsY = height * .695;
    const closing = smooth(time, 108500, 110000);
    const chart = { x: right, y: height * .045, w: rightWidth, h: mix(height * .83, cardsY - height * .057, closing) };

    return {
      width, height, tall, map, chart,
      dial: { x: map.x, y: map.y + side + height * .046, w: map.w, h: height * .13 },
      cards: { x: right, y: cardsY, w: rightWidth, h: height - cardsY - 48 },
      pendulum: { x: right + rightWidth * .12, y: height * .08, w: rightWidth * .76, h: height * .59 },
      note: { x: right, y: height * .31, w: rightWidth, h: height * .38 },
    };
  }

  const swept = smooth(time, 10500, 12200);
  const island = smooth(time, 22500, 23700) * (1 - smooth(time, 28000, 29000));
  const zoom = smooth(time, 42000, 43300);
  const compact = smooth(time, 80000, 81500);
  const entropy = smooth(time, 97500, 98900);
  const closing = smooth(time, 108500, 110500);
  const sweepSide = mix(mix(.48, .57, swept), .37, island);
  const fraction = mix(mix(sweepSide, .39, zoom), .17, compact);
  const top = mix(mix(24, 17, swept), 12, entropy);
  const side = Math.min(width - 40, height * fraction);
  const map = { x: mix((width - side) / 2, 18, entropy), y: top, w: side, h: side };
  const dial = { x: 12, y: map.y + side + mix(19, 13, zoom), w: width - 24, h: mix(40, 37, zoom) };
  const dialGap = time >= 12200 && time < 29000 ? 52 : dial.h + 8;
  const entropyY = mix(map.y + side + 17, Math.max(76, map.y + side + 15), closing);
  const chartY = mix(dial.y + dialGap, entropyY, entropy);
  const cardsH = Math.max(60, height * .18);
  const statusH = Math.max(31, height * .09);
  const narrow = width < 300;
  const cardsY = height - cardsH - statusH - (narrow ? 2 : 0);
  const chart = { x: 8, y: chartY, w: width - 16, h: Math.max(16, mix(height - 7, cardsY - (narrow ? 2 : 4), closing) - chartY) };
  const pendulumY = map.y + side + 18;
  const noteX = map.x + side + 12;

  return {
    width, height, tall, map, dial, chart,
    cards: { x: 8, y: cardsY, w: width - 16, h: cardsH },
    pendulum: { x: width * .16, y: pendulumY, w: width * .68, h: Math.max(24, height - pendulumY - 54) },
    note: entropy > 0.99
      ? { x: noteX, y: map.y + 2, w: width - noteX - 8, h: side }
      : { x: width * .04, y: Math.min(height - 42, dial.y + dial.h + 5), w: width * .92, h: Math.max(38, height - dial.y - dial.h - 6) },
  };
}

export function plotBox(layout: Layout, header: number, footer: number, right = 15): Box {
  const chart = layout.chart;
  const left = layout.tall ? 23 : 37;

  return { x: chart.x + left, y: chart.y + header, w: chart.w - left - right, h: Math.max(5, chart.h - header - footer) };
}

export function growthBox(layout: Layout): Box {
  return plotBox(layout, layout.tall ? 48 : 67, layout.tall ? 36 : 44, layout.tall ? 31 : 45);
}

export function barBox(layout: Layout): Box {
  return plotBox(layout, layout.tall ? 20 : 35, layout.tall ? 55 : 66, 13);
}

export function rulerTarget(layout: Layout): Box {
  const plot = plotBox(layout, layout.tall ? 14 : 35, layout.tall ? 28 : 38, layout.tall ? 9 : 18);
  const labelGutter = layout.tall ? 8 : 3;

  return { ...plot, x: plot.x + labelGutter, w: plot.w - labelGutter };
}
