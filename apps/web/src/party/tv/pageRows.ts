// The TV page's rows of goes ride a track (ScreeningPage.tsx), as Story's page does on the phone
// (endgame/EndgameColumn.tsx useTrack): the row on the playhead is kept near the line of the box,
// and the track glides there one row at a time. The TV's own layout part: every row is one pitch
// tall and the box holds a whole number of them, so the track at rest never cuts a row at the box's
// edge, and no row is hidden or shown by itself while it plays. Rows come and go only by sliding
// past the box's edge. Pure geometry, in the list's own pixels.

export interface RowTrack {
  /** Rows the box holds whole. */
  readonly fits: number;
  /** The box's height: `fits` whole rows. */
  readonly height: number;
  /** The row at the box's top. */
  readonly first: number;
  /** How far the track is moved up: `first` whole rows. */
  readonly y: number;
}

/**
 * The track for `n` rows of `pitch`, in a room `room` tall, the playing row `target` kept on the
 * line, `line` of the way down the box. A list that fits never moves; a longer one never runs past
 * its end.
 */
export function rowTrack(
  n: number,
  pitch: number,
  room: number,
  target: number,
  line = 0.4,
): RowTrack {
  if (pitch <= 0) return { fits: n, height: room, first: 0, y: 0 };
  const fits = Math.max(1, Math.floor(room / pitch + 1e-6));
  const height = fits * pitch;
  if (n <= fits) return { fits, height, first: 0, y: 0 };
  const t = Math.max(0, Math.min(n - 1, target));
  const first = Math.max(
    0,
    Math.min(n - fits, t - Math.floor((fits - 1) * line)),
  );
  return { fits, height, first, y: first * pitch };
}
