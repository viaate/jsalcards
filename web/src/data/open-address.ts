/**
 * Where a link to one school or one district finds its own small files, from
 * its id alone: its open file, which the build writes from the directory
 * (open-format.ts), and its part of the chances, which the pipeline publishes
 * beside predictions/latest.json in the same commit (docs/predict.md).
 *
 * Read by the opener in the page's head (app/opener.ts) and by the build
 * (tools/open-files.ts), and by nothing else, so the opener is one file. This
 * module has no imports, so Node loads it directly.
 */

/** The folder of the open files of `version`, in the data folder. */
export function openFolder(version: string): string {
  return `schools/open/${version}/`;
}

/** How many files the schools go in, and the districts: primes, as ids come in even steps. */
export const SCHOOL_BUCKETS = 4093;
export const DISTRICT_BUCKETS = 1021;
/** How many parts the pipeline cuts predictions/latest.json into. */
export const PREDICTION_PARTS = 127;

/** An id as a number: a private school's 8 letters and digits in base 36, any other's digits. */
function numberOf(id: string): number {
  return parseInt(id, id.length === 8 ? 36 : 10);
}

/** The bucket of a school: a public school's by its id's first 10 digits, so neighbors share one. */
export function schoolBucket(id: string): number {
  return numberOf(id.length === 12 ? id.slice(0, 10) : id) % SCHOOL_BUCKETS;
}

export function districtBucket(id: string): number {
  return numberOf(id) % DISTRICT_BUCKETS;
}

/** The part of the chances a school or a district is in: a public school's is its district's. */
export function partOf(id: string): number {
  return numberOf(id.length === 12 ? id.slice(0, 7) : id) % PREDICTION_PARTS;
}

/** Where a part of the chances is, beside predictions/latest.json. */
export function partPath(part: number): string {
  return `predictions/parts/${String(part)}.json`;
}
