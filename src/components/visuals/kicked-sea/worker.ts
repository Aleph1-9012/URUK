import { computeFilmData, type FilmData } from './math';

export type FilmMessage = { type: 'ready'; data: FilmData } | { type: 'error'; reason: string };

try {
  const data = computeFilmData();
  const transfer = [
    data.opening.buffer,
    ...data.frames.map((frame) => frame.points.buffer),
    data.inset.points.buffer,
    data.island.rings.buffer,
    data.island.sea.buffer,
    data.rates.values.buffer,
    data.starts.buffer,
    data.seaPair.first.buffer,
    data.seaPair.second.buffer,
    data.seaPair.logDistances.buffer,
    data.islandPair.first.buffer,
    data.islandPair.second.buffer,
    data.islandPair.logDistances.buffer,
    data.growth.sea.buffer,
    data.growth.island.buffer,
    data.strip.points.buffer,
    data.strip.vectors.buffer,
    data.strip.logs.buffer,
    data.strip.nativeLogs.buffer,
  ];
  const message: FilmMessage = { type: 'ready', data };
  postMessage(message, { transfer });
} catch (cause) {
  const message: FilmMessage = { type: 'error', reason: cause instanceof Error ? cause.message : String(cause) };
  postMessage(message);
}
