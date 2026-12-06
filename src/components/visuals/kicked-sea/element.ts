import { defineFilm } from '../../plate/controller';
import { runNumerics } from '../../plate/numerics';
import { KickedSeaFilm } from './film';
import { TIMELINE } from './story';
import type { FilmMessage } from './worker';

defineFilm('uruk-kicked-sea', TIMELINE, (film) => {
  const drawing = new KickedSeaFilm(film.root, film.context);

  runNumerics<FilmMessage>(film, {
    start: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    onMessage(message, numerics) {
      if (message.type === 'error') {
        numerics.fail(message.reason);

        return;
      }

      drawing.setData(message.data);
      numerics.ready();
      film.redraw();
    },
    cannotFinish: 'The standard-map calculations could not finish.',
  });

  return drawing;
});
