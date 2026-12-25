import { PREDICTION_PARTS } from '../src/data/open-address';

/** The part of the chances a path asks for (predictions/parts/<n>.json), or null for any other. */
const PART = /predictions\/parts\/(\d+)\.json$/;

/**
 * The part of the chances `path` asks a live root for, cut from `whole`, the predictions file it
 * serves, as the pipeline publishes the two in one commit (docs/predict.md); null for any other
 * path. It keeps every row of the made-up file: a page looks its own up in it.
 */
export function partFrom(whole: string, path: string): string | null {
  const part = PART.exec(path)?.[1];
  if (part === undefined) return null;
  const file = JSON.parse(whole) as { readonly schools?: readonly unknown[] };
  return JSON.stringify({
    ...file,
    part: Number(part),
    parts: PREDICTION_PARTS,
    school_rows: (file.schools ?? []).map((_, row) => row),
  });
}
