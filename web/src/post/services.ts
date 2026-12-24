/**
 * What the post page works with, imported once it shows (as app/boot.ts is for the map): the
 * search, the directory and the live files, and the stories and pictures made from them.
 */
import { DATA_FILES } from 'virtual:snowlight/data-files';

import { readLiveFiles } from '../app/school';
import type { LiveFiles } from '../app/school';
import { createSearchController, searchOptions } from '../app/search';
import type { SearchOption } from '../app/search';
import { pictureWords, townName } from '../copy-post';
import type { PostStory } from '../copy-post';
import { loadDirectory } from '../data/directory';
import type { Directory } from '../data/directory';
import { DATA_PATHS, createDataFiles, dataRootFor, withLiveRoot } from '../data/files';
import { bestKnown, foundFor } from './find';
import { drawPicture, framing, mapPicture } from './picture';
import { storiesFor } from './story';
import type { Place, Stories, Told } from './story';

export interface Picture {
  readonly file: File;
  readonly alt: string;
  /** False where the map did not draw. */
  readonly map: boolean;
}

/** A place read: its stories, and the files they came from. */
export interface Reading {
  readonly stories: Stories;
  readonly directory: Directory;
  readonly live: LiveFiles;
  readonly now: Date;
  readonly town: Place;
}

export interface PostServices {
  search(text: string): void;
  /** The place a result names, read now; 'stale' or 'no-schools' where there is nothing to tell. */
  read(option: SearchOption): Promise<Reading | 'stale' | 'no-schools'>;
  picture(reading: Reading, told: Told<PostStory>): Promise<Picture>;
}

export function openServices(
  onOptions: (options: readonly SearchOption[] | null) => void,
): PostServices {
  const files = withLiveRoot(
    createDataFiles(DATA_FILES, dataRootFor(import.meta.env.BASE_URL, location.href)),
    import.meta.env.VITE_SNOWLIGHT_LIVE_ROOT,
    import.meta.env.VITE_SNOWLIGHT_LIVE_LOOPBACK === '1',
  );
  let loading: Promise<Directory | null> | null = null;
  /** The directory, read once; a read that failed is made again at the next pick. */
  const directoryOnce = (): Promise<Directory | null> => {
    loading ??= loadDirectory(files).catch(() => {
      loading = null;
      return null;
    });
    return loading;
  };
  void directoryOnce();
  const search = createSearchController({
    indexUrl: files.url(DATA_PATHS.searchIndex),
    onResults: (results) => {
      onOptions(
        results === null
          ? null
          : searchOptions(results, 'place')
              .filter(({ hit }) => hit.kind !== 'zip')
              // A town by the name in use, as the words have it; the map's own list keeps the index's.
              .map((option) =>
                option.hit.kind === 'city'
                  ? { ...option, name: townName(option.name, option.hit.state) }
                  : option,
              ),
      );
    },
  });
  search.warm();
  return {
    search(text) {
      search.query(text);
    },
    async read(option) {
      const { hit } = option;
      const [directory, live, same] = await Promise.all([
        directoryOnce(),
        readLiveFiles(files, undefined, {
          closings: 'fresh',
          covered: false,
          predictions: 'fresh',
        }),
        hit.kind === 'city' ? search.lookup(townName(hit.name, hit.state)) : null,
      ]);
      if (directory === null) return 'stale';
      const known = bestKnown(same?.cities ?? [], hit);
      const found = foundFor(directory, hit, option, known);
      if (found === null) return 'no-schools';
      const now = new Date();
      const stories = storiesFor({ directory, live, ...found, now });
      return stories.stale ? 'stale' : { stories, directory, live, now, town: found.place };
    },
    async picture({ directory, live, now, town }, { story, marks }) {
      const view = framing(marks, story.area ? null : town);
      const map = await mapPicture(view, directory, live, now);
      const words = pictureWords(story);
      const blob = await drawPicture(map, view, marks, words);
      const place = story.place.toLowerCase().replace(/[^a-z0-9]+/gu, '-');
      const name = `snowlight-${place.replace(/-$/u, '')}.png`;
      return {
        file: new File([blob], name, { type: 'image/png' }),
        alt: words.alt,
        map: map !== null,
      };
    },
  };
}
