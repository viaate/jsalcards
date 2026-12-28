/**
 * Everything the app does besides drawing its shell and the map, loaded
 * after the first paint so none of it weighs on the first frame:
 *
 * - the pinned school, opened on a plain visit (src/state/pin.ts);
 * - a linked or pinned selection, placed on the map once the data allows;
 * - search: the index loads on the first focus of the search field;
 * - today's schools lit on the glow layer (App.svelte puts it on the map), the
 *   time of the live file they come from, for the update time, and how many
 *   are lit in each status, for the legend; and every school as dust on it,
 *   read the first time the map shows the dust;
 * - the service worker, registered once the map is on screen;
 * - a past storm day in live's place, from the menu or a link with replay=
 *   (app/replay.ts, loaded with the first): live is held meanwhile, and its
 *   counts and time reach the page only while no replay is on; a day that has
 *   not come in a while is given up, and live shows;
 * - the school a pick or a link opens: its detail panel (ui/DetailPanel.svelte)
 *   and its view (app/school.ts), loaded when a school is first opened, and the
 *   pin;
 * - the ZIP code a pick, a typed ZIP code or a link opens: its area panel
 *   (ui/AreaPanel.svelte) and its view (app/area.ts), loaded when a ZIP code
 *   is first opened, the map taking in its schools beside the panel;
 * - the district a pick or a link opens: its panel (ui/district-host.ts) and
 *   its view (app/district.ts), both loaded when a district is first opened,
 *   the map taking in its schools beside the panel;
 * - a school clicked or tapped on the map, once it is on screen
 *   (map/school-taps.ts), handed to the page to open as a pick of it, and a
 *   tap on several schools, which zooms the map in toward them.
 *
 * Each panel's code loads through late-code.ts: its files are fetched before
 * it is imported, again after a failed download, so one lost request never
 * keeps a panel out for as long as the page is open. Search's client and its
 * results list, the account sheet, replay mode, the menu and the line that
 * names the day the map shows load the same way.
 *
 * A build that ships no data requests nothing under data/: the glow stays
 * dark, search shows nothing and no selection moves the map.
 */

import AREA_FILES from 'virtual:snowlight/files/area';
import AREA_PANEL_FILES from 'virtual:snowlight/files/area-panel';
import MAP_DAY_FILES from 'virtual:snowlight/files/map-day-host';
import MENU_FILES from 'virtual:snowlight/files/menu';
import MENU_HOST_FILES from 'virtual:snowlight/files/menu-host';
import MODE_HOST_FILES from 'virtual:snowlight/files/mode-host';
import REPLAY_FILES from 'virtual:snowlight/files/replay';
import SCHOOL_TAPS_FILES from 'virtual:snowlight/files/school-taps';
import DETAIL_PANEL_FILES from 'virtual:snowlight/files/detail-panel';
import DISTRICT_FILES from 'virtual:snowlight/files/district';
import DISTRICT_HOST_FILES from 'virtual:snowlight/files/district-host';
import ACCOUNT_SHEET_FILES from 'virtual:snowlight/files/account-sheet';
import SEARCH_FILES from 'virtual:snowlight/files/search';
import SEARCH_RESULTS_FILES from 'virtual:snowlight/files/search-results';
import SCHOOL_FILES from 'virtual:snowlight/files/school';

import type { Basemap, MapView } from '../map/basemap';
import type { Place } from '../map/basemap/limits';
import type { Glow } from '../map/glow-mount';
import { keepClicks } from '../map/kept-clicks';
import type { SchoolHit, SchoolTaps } from '../map/school-taps';
import type { SearchHit, SearchResults } from '../search';
import { SHOW_ALL, showsSchool } from '../state/filter';
import type { MapFilter } from '../state/filter';
import { createPinStore } from '../state/pin-store';
import type { PinStore } from '../state/pin-store';
import { EMPTY_STATE, sameState } from '../state/url';
import type { Selection, SelectionKind } from '../state/url';
import type { UrlStore } from '../state/url-store';
import { PUBLISHED_PATHS } from '../types/generated';
import type { DistrictId, LocalDate, SchoolId, UtcInstant } from '../types/generated';
import type { StatusCounts } from '../data/closings';
import type { LaterRows, MapDays } from '../data/live';
import type AccountSheet from '../ui/account/AccountSheet.svelte';
import type AreaPanel from '../ui/AreaPanel.svelte';
import type DetailPanel from '../ui/DetailPanel.svelte';
import type SearchResultsList from '../ui/SearchResults.svelte';
import type { DistrictPanelHost } from '../ui/district-host';
import type { LaterHost } from '../ui/later-host';
import type { DayLine } from '../ui/map-day-host';
import { AREAS_INDEX_PATH } from '../data/areas-format';
import type { AreaSource } from '../data/areas';
import type { DetailsSource } from '../data/details';
import { DATA_PATHS } from '../data/files';
import { askedAgain, keepingAnswers } from './asked-again';
import { createAppData, dustSource, locate, startLiveGlow } from './data';
import { codeInTime, lateCode } from './late-code';
import type { AppData, LiveGlow, Target } from './data';
import { clearOfPanel, fitClearOfPanel, mapInView } from './frame';
import type { Screen } from './frame';
import { createSearchController, nearView, searchOptions } from './search';
import type { SearchController, SearchOption } from './search';
import type { MenuView } from './menu';
import type { Menu } from '../ui/menu-host';
import type { EarlySchool, SchoolHint, SchoolView, WatchOptions } from './school';
import type { AreaHint, AreaView, WatchAreaOptions } from './area';
import type { AreaRecord } from '../data/areas';
import type { EarlyDistrict, WatchDistrictOptions } from './district';
import type { Active, Controller, ReplayBar } from './replay';
import { startDiagnostics } from './diagnostics';
import { startLegal } from './legal';
import { startPageLink } from './page-link';
import type { Aim, Opening } from './opening';
import { startServiceWorker } from './service-worker';
import { ZOOM, selectionForHit, startupSelection, viewForHit, zipHit } from './startup';
import { THEME_RETRY, THEME_STORAGE_KEY } from '../theme/event';

export type { Screen } from './frame';
export type { StatusCounts } from '../data/closings';
export type { SchoolHit } from '../map/school-taps';
export type { Target } from './data';
export type { SearchOption } from './search';
export type { MenuView } from './menu';
export type { ReplayBar } from './replay';
export type { MapFilter } from '../state/filter';
export type { NearbyView, SchoolHint, SchoolView } from './school';
export type { AreaHint, AreaSchoolView, AreaView } from './area';

/**
 * How long a past day may hold the live map dark, or a press on one wait, with nothing more of it
 * coming: 30 s, so files that take 20 s each to answer still open it. The time starts again with
 * each piece of its code's scripts, as its style sheet is asked for (after them) and once that is
 * in, with each piece of its own file, and as a page that slept past its end wakes; there is no
 * limit on the whole. A request that has stalled is asked for again after 3 s, 7 s, 13 s and 23 s
 * meanwhile, and what one that starts over brings again counts once (late-code.ts downloads).
 */
const DAY_WAIT_MS = 30_000;
/**
 * From which try on one for a file of that code that fails outright has live show: the fourth, 7 s
 * after the first where each fails at once. A file that keeps failing (blocked by a filter, say)
 * seldom comes later. With every file in, the import has two (late-code.ts `lost`).
 */
const DAY_TRIES = 4;

/**
 * How long the menu waits on the code of its parts, and then on a file of theirs, with nothing
 * more of it coming, in ms. It shows whole, once each is read: past that, without what is missing.
 */
const MENU_WAIT_MS = 10_000;

/** From which try on one for them that fails outright has the menu show without its parts. */
const MENU_TRIES = 3;

export interface BootOptions {
  readonly links: UrlStore;
  /**
   * Settles once the address is read, when its store's code came after the
   * app started (state/late-url-store.ts): true when it opens as a link would.
   * What the app opens with, the link or the pinned school, waits for it. By
   * default the address is read already.
   */
  readonly addressOpens?: Promise<boolean>;
  /**
   * Settles once the formatters are in (app/late-formats.ts). The menu's and
   * the panel's code import them, and are asked for only after it. By default
   * they are in already.
   */
  readonly formats?: Promise<unknown>;
  /**
   * The school or district the page opened on, whose answer and map come before everything else
   * (app/opening.ts). None by default, and nothing waits.
   */
  readonly opening?: Opening | undefined;
  /** The map once its first frame is up; undefined when it cannot start. */
  readonly map: Promise<Basemap | undefined>;
  /**
   * The same map as soon as it takes input, before its first frame is up:
   * clicks on schools are kept from then. The map's first frame by default.
   */
  readonly mapCreated?: Promise<Basemap | undefined>;
  /** The glow layer on that map; null when the map or the layer cannot start. */
  readonly glow: Promise<Glow | null>;
  /** Aborted when the app goes away. */
  readonly signal: AbortSignal;
  /** Moves the map to a place (the shell keeps it for later if the map is not up yet). */
  readonly show: (target: Target) => void;
  /**
   * The screen, the foot of the search strip over the map and the panel shown
   * over it (frame.ts): a school a pick or a link opens is framed clear of its
   * panel on it, and a tap on several schools zooms them into the map the
   * panel shown, if any, leaves in view.
   */
  readonly screen?: () => Screen;
  /**
   * The view that shows a place clear of what the page puts over the map for
   * what it opens (a school's panel), for tests; by default a school is
   * framed clear of its panel on `screen`, and any other place, or any place
   * without one, is shown as it is.
   */
  readonly frame?: Frame;
  /** The results list's element id; options are numbered under it. */
  readonly listId: string;
  /** The newest text's results as options, or null to show nothing. */
  readonly onResults: (options: readonly SearchOption[] | null) => void;
  /**
   * The locate button's own ask for where the person is, for an address that asks for their area
   * (/?near, near-link.ts): `done` gets the place, or null. Without it such an address asks nothing.
   */
  readonly locate?: (done: (place: Place | null) => void) => void;
  /** The generated_at of the live file the map shows, for the update time; null when none is. */
  readonly onUpdated?: (generatedAt: UtcInstant | null) => void;
  /**
   * How many schools the map lights in each status, of the kinds the menu's
   * filter shows, for the legend and the menu; null while none is lit.
   */
  readonly onCounts?: (counts: StatusCounts | null) => void;
  /**
   * The past day the map shows as it comes on, with the bar that names it
   * (ui/ReplayBar.svelte), or null as live comes back: the page puts the bar
   * in the update time's place, and opens its panels for that day.
   */
  readonly onReplay?: (replay: { day: LocalDate; bar: ReplayBar } | null) => void;
  /**
   * A school clicked or tapped on the map, its dot, its dust, its name or its light:
   * the page opens it as a pick of it would. Without it, a click opens nothing.
   */
  readonly onSchool?: (school: SchoolHit) => void;
  /** Whether the account sheet is open, or waits on its code (accountSheet); never by default. */
  readonly sheetOpen?: () => boolean;
  /** Data files to read, for tests; defaults to the ones this build ships. */
  readonly data?: AppData;
}

export interface Services {
  /** Whether this build ships a search index; without one, search shows nothing. */
  readonly searchable: boolean;
  /**
   * Shows a past storm day in live's place, as a new history entry, once it
   * is read and lit; one that cannot be shown changes nothing. Null goes back
   * to live, also as a new entry. With `ahead`, the day is only read and lit,
   * ahead of a press on it, and nothing on screen changes.
   */
  replay(day: LocalDate | null, ahead?: boolean): void;
  /** Starts loading the search index (first focus). */
  warmSearch(): void;
  /**
   * Searches `text`; results arrive through onResults. Good matches near
   * where the map is looking come first.
   */
  query(text: string): void;
  /**
   * Opens what a result names and moves the map to it, as one new history
   * entry (a city's holds its view alone), so Back returns to the place before.
   * Of a result, only what it is and where it is counts.
   */
  pick(hit: Pick<SearchHit, 'kind' | 'id' | 'lat' | 'lon'>): void;
  /**
   * Reads a school for its detail panel and keeps its view current:
   * `onView` hears each new view, and null when there is no such school.
   * `hint` is what a search pick already knows. The panel is for the past day
   * shown as it opens, if any; `day`, the day the page shows, is given so a
   * change of it opens the panel again. Returns the function that stops it.
   */
  watchSchool(
    id: SchoolId,
    hint: SchoolHint | null,
    onView: (view: SchoolView | null) => void,
    day?: LocalDate | null,
  ): () => void;
  /**
   * Reads the schools around a ZIP code for its area panel and keeps its view
   * current: `onView` hears each new view, and null when there is no area for
   * it (or this build ships none). `hint` is what a search pick already knows.
   * The panel is for the past day shown as it opens, if any, as a school's is.
   * Returns the function that stops it.
   */
  watchArea(
    zip: string,
    hint: AreaHint | null,
    onView: (view: AreaView | null) => void,
    day?: LocalDate | null,
  ): () => void;
  /**
   * The school panel's component (ui/DetailPanel.svelte), loaded with the first school
   * opened: its files fetched first, again after a failed download (late-code.ts).
   */
  schoolPanel(): Promise<typeof DetailPanel>;
  /** The area panel's component (ui/AreaPanel.svelte), loaded with the first ZIP code, as that is. */
  areaPanel(): Promise<typeof AreaPanel>;
  /** The search results list's component (ui/SearchResults.svelte), loaded with the first focus, as those are. */
  searchResults(): Promise<typeof SearchResultsList>;
  /** The account sheet's component (ui/account/AccountSheet.svelte), loaded as it first opens, as those are. */
  accountSheet(): Promise<typeof AccountSheet>;
  /** A typed ZIP code's search result, once the index is in; null where search has no such ZIP code. */
  findZip(zip: string): Promise<SearchOption | null>;
  /** Searches `text` and hands back what it finds (the admin view's search): null without an index. */
  lookup(text: string): Promise<SearchResults | null>;
  /**
   * Opens a school by its id alone (a saved school): the map goes to it and its panel opens,
   * as a pick does. A school the directory does not hold opens nothing.
   */
  openSchool(id: SchoolId): void;
  /** One school of a district (its first in the directory), or null: for checking what the map shows. */
  schoolOf(district: DistrictId): Promise<SchoolId | null>;
  /** The site's data files and directory, for the admin view's overview. */
  readonly data: AppData;
  /** The pinned school ("My school"). */
  readonly pins: PinStore;
  /**
   * What the menu shows beside About (app/menu.ts), read once, the first
   * time the menu opens; a part whose file this build does not ship, or that
   * cannot be read, is left out. Rejects where the code that reads them cannot
   * be had: the next call asks for it again, as it does for a file that got no
   * answer (`unread`).
   */
  menu(): Promise<MenuView>;
  /**
   * Opens the menu under the search field from its button, or closes it; its
   * code loads with the first press (ui/menu-host.ts). `counts` gives how many
   * schools the map lights in each status, for its rows.
   */
  toggleMenu(button: HTMLElement, counts: () => StatusCounts | null): void;
  /**
   * Back to what a first visit opens on, for the wordmark: nothing open, the
   * menu closed, live in place of any past day, and an address with none of
   * it, as one new history entry, so Back returns to where they were. The
   * pinned school stays pinned, and the menu's filter stays as it is. The map
   * itself is the page's to move (Basemap showHome).
   */
  home(): void;
  /**
   * Shows only what the menu's filter keeps: the lit schools of its status
   * and kinds on the glow, the school dots, dust and names of its kinds on
   * the map, and the open school's whatever its kind.
   */
  filter(filter: MapFilter): void;
}

/** Whether a school with these kind flags shows under this filter, for the glow's dust. */
function kindsShown(filter: MapFilter): (flags: number) => boolean {
  return (flags) => showsSchool(filter, flags);
}

/** A view, as it shows a place clear of what the page puts over the map for what it opens. */
type Frame = (view: MapView, selection: Selection | null) => MapView;

export function boot(options: BootOptions): Services {
  const { links, signal, screen, opening, formats = Promise.resolve() } = options;
  /** What a link's answer and the map around it do not need waits for them. */
  const later = opening?.near ?? Promise.resolve();
  const data = options.data ?? createAppData();
  /** Whether this build ships the schools around each ZIP code: a ZIP code opens a panel then. */
  const areas = data.files.has(AREAS_INDEX_PATH);
  /** Whether this build ships the directory: a district opens its panel then. */
  const districts =
    data.files.has(PUBLISHED_PATHS.schoolDirectory) && data.files.has(DATA_PATHS.points);
  /** The district panel, once its code is in (it loads when a district first opens). */
  let districtHost: DistrictPanelHost | null = null;
  /** The screen, with the district's panel as the panel shown over it while that one shows. */
  const screenNow =
    screen === undefined
      ? undefined
      : (): Screen => {
          const shown = screen();
          const panel = districtHost?.panel();
          return panel === undefined ? shown : { ...shown, panel: panel.getBoundingClientRect() };
        };
  const frame: Frame | undefined =
    options.frame ??
    (screenNow === undefined
      ? undefined
      : (view, selection) =>
          selection?.kind === 'school' ||
          (selection?.kind === 'zip' && areas) ||
          (selection?.kind === 'district' && districts)
            ? clearOfPanel(view, screenNow())
            : view);
  /** The view that takes in a box of places beside the panel, where the page has a screen. */
  const fit =
    screenNow === undefined
      ? undefined
      : (box: readonly [number, number, number, number]) =>
          fitClearOfPanel(box, screenNow(), ZOOM.areaMax);
  /** The view that takes in a district's schools beside its panel, where it opens one. */
  const fitDistrict =
    screenNow === undefined || !districts
      ? undefined
      : (box: readonly [number, number, number, number]) =>
          fitClearOfPanel(box, screenNow(), ZOOM.districtMax);
  const pins = createPinStore();
  /** The map from the moment it takes input. */
  let created: Basemap | undefined;
  void (options.mapCreated ?? options.map).then((map) => {
    created = map;
  });
  /** Whether the person is at the search field: what it needs is tried for only while they are. */
  const searching = (): boolean => (document.activeElement?.closest('.search') ?? null) !== null;
  const search: SearchController = createSearchController({
    indexUrl: data.files.url(DATA_PATHS.searchIndex),
    // Its files fetched first, each again after a failed download (late-code.ts).
    code: (asked) =>
      lateCode(SEARCH_FILES, () => import('../search'), {
        signal,
        wanted: () => searching() || asked(),
      }),
    onResults: (results) => {
      const shown = results === null ? null : searchOptions(results, options.listId);
      // What the streets a pick of the first place shown flies to need comes while they choose.
      const first = shown?.[0]?.hit;
      created?.prepareStreets(first === undefined ? undefined : viewForHit(first));
      options.onResults(shown);
    },
  });

  /** Where the last flight a pick or a tap set off was going: for a flight stopped short. */
  let flight: MapView | null = null;

  // Each panel's code and its view's, loaded when first needed: its files fetched first, each
  // again after a failed download, so one lost request never keeps it out (late-code.ts). The
  // tries go on only while a panel that needs the code is open, and start again as the next
  // asks: the page never loads again for a panel no longer open.
  const late = (...kinds: SelectionKind[]) => ({
    signal,
    wanted: () => kinds.some((kind) => links.state.selection?.kind === kind),
  });
  /**
   * A module a link's page asks for once the near map is drawn, seconds later than any other visit
   * does: a connection lost just then never keeps it out, its files fetched, again until they come,
   * before the first import (late-code.ts: a sheet or a module lost to an import may stay lost).
   */
  const lateForLink = <T>(files: readonly string[], load: () => Promise<T>): Promise<T> =>
    opening === undefined ? load() : lateCode(files, load, { signal, lost: () => undefined })();
  const schoolModule = lateCode(
    SCHOOL_FILES,
    () => import('./school'),
    late('school', 'zip', 'district'),
  );
  const schoolPanel = lateCode(
    DETAIL_PANEL_FILES,
    () => import('../ui/DetailPanel.svelte'),
    late('school'),
  );
  const areaModule = lateCode(AREA_FILES, () => import('./area'), late('zip'));
  const areaPanel = lateCode(AREA_PANEL_FILES, () => import('../ui/AreaPanel.svelte'), late('zip'));
  const searchResults = lateCode(SEARCH_RESULTS_FILES, () => import('../ui/SearchResults.svelte'), {
    signal,
    wanted: searching,
  });
  const accountSheet = lateCode(
    ACCOUNT_SHEET_FILES,
    () => import('../ui/account/AccountSheet.svelte'),
    { signal, wanted: options.sheetOpen ?? (() => false) },
  );
  const districtModule = lateCode(DISTRICT_FILES, () => import('./district'), late('district'));
  const districtHostModule = lateCode(
    DISTRICT_HOST_FILES,
    () => import('../ui/district-host'),
    late('district'),
  );

  /**
   * The area panel's code and the areas' reader, loaded when a ZIP code first opens: kept once
   * in, and while on its way (its code is tried for until it comes). Each ask is a call of its
   * code's, which starts its tries again if they stopped with no panel open (late-code.ts).
   */
  let areaCode: Promise<{
    areas: AreaSource;
    bounds: (area: AreaRecord) => readonly [number, number, number, number];
    watch: (watchOptions: WatchAreaOptions) => () => void;
  }> | null = null;
  const loadAreaCode = (): NonNullable<typeof areaCode> => {
    const code = formats.then(areaModule);
    areaCode ??= code.then((module) => ({
      areas: module.createAreaSource(data.files),
      bounds: module.areaBounds,
      watch: module.watchArea,
    }));
    return areaCode;
  };
  /** Around a ZIP code's point and every school of its area: [west, south, east, north], or null. */
  const areaBox = async (
    zip: string,
  ): Promise<readonly [number, number, number, number] | null> => {
    const { areas: source, bounds } = await loadAreaCode();
    const area = await source.get(zip);
    return area === null ? null : bounds(area);
  };
  /** A ZIP code a link opens without a view: the map takes in its schools once they are read. */
  const goToArea = async (zip: string): Promise<void> => {
    const [box, map] = await Promise.all([areaBox(zip).catch(() => null), options.map]);
    const opened = links.state.selection;
    if (box === null || map === undefined || map.moved || aborted() || fit === undefined) return;
    if (opened?.kind !== 'zip' || opened.id !== zip) return;
    flight = fit(box);
    // Opened straight there, as a linked school is, with no flight on the way.
    options.show({ view: flight, open: true });
  };

  /**
   * What the link's own small files say (data/open.ts), read once, for the first panel that opens
   * on it; and where its place is, for the map to open there. Null for any other, and from then on.
   */
  let early =
    opening === undefined
      ? null
      : readOpening(opening, frame, fitDistrict, links.state.view === null);
  const earlyFor = (id: string): typeof early => {
    const found = early;
    early = null;
    return opening?.id === id && linkedDay === null ? found : null;
  };
  /** The panel shows the answer: the map may come, once the page has drawn it. */
  const onAnswer = (): void => {
    requestAnimationFrame(() => setTimeout(() => opening?.answer(), 0));
  };
  if (opening !== undefined) {
    void options.map.then((map) => {
      if (map === undefined) opening.arrive();
    });
    // Closed, or on to something else: nothing is waited for any more.
    signal.addEventListener(
      'abort',
      links.subscribe(({ selection }, origin) => {
        if (origin !== 'initial' && selection?.id !== opening.id) opening.arrive();
      }),
    );
  }

  // A link opens as sent; a plain visit opens the pinned school, without a history entry.
  const open = (): void => {
    const ask = options.locate;
    if (
      ask !== undefined &&
      /[?&]near(?:[=&]|$)/u.test(location.search) &&
      links.state.selection === null &&
      links.state.view === null
    ) {
      // The person's own area, not the pinned school: that is what they asked for.
      void import('./near-link')
        .then(({ startNear }) => {
          if (signal.aborted) return;
          startNear({
            locate: ask,
            showNear: async (place) => (await options.map)?.showNear(place) === true,
            opened: () => links.state.selection !== null,
            signal,
          });
        })
        .catch(() => undefined);
      return;
    }
    const first = startupSelection(links.state, pins.school);
    if (first !== null && links.state.selection === null) {
      links.select(first, { replace: true });
    }
    const selection = links.state.selection;
    if (selection === null || links.state.view !== null) return;
    const go = (): Promise<void> =>
      goToSelection(data, selection, search, options, frame, fitDistrict);
    // The map is made at the place already, where the link's own file said where that is and the
    // address was read, both in time. Else it goes there from the country; nowhere to go to, and
    // nothing waits for it any more.
    if (opening?.id === selection.id) {
      void opening.aim.then(async (aim) => {
        if (aim !== null && (await options.map)?.national !== true) return;
        await go().catch(() => undefined);
        if ((await options.map)?.national !== false) opening.arrive();
      });
    } else if (selection.kind === 'zip' && areas && fit !== undefined) void goToArea(selection.id);
    else void go();
  };
  if (options.addressOpens === undefined) open();
  else {
    void options.addressOpens.then((opens) => {
      if (opens && !signal.aborted) open();
    });
  }

  // A function, so each check reads the signal afresh after an await.
  const aborted = (): boolean => signal.aborted;
  /** The map, once it is up, for where the person is looking when they search. */
  let basemap: Basemap | undefined;
  void options.map.then((map) => {
    basemap = map;
  });
  const near = (): ReturnType<typeof nearView> => {
    if (basemap === undefined) return undefined;
    const container = basemap.map.getContainer();
    return nearView(basemap.view, container.clientWidth, container.clientHeight);
  };
  const glow = options.glow;
  let live: LiveGlow | null = null;
  /** The menu's filter, kept for the live glow while it starts: everything, as every visit opens. */
  let filter: MapFilter = SHOW_ALL;
  /** The past day shown in live's place, or null while live is shown. */
  let replayOn: Active | null = null;
  /** The past day the address asks for, if any. */
  const linked = (): string | null => new URLSearchParams(location.search).get('replay');
  /** A link asks for a past day: live starts held, so it never shows first. */
  const askedDay = linked();
  let liveHeld = askedDay !== null;
  const holdLive = (held: boolean): void => {
    liveHeld = held;
    live?.hold(held);
  };
  /** Counts for the legend and the menu, once the page's face is in, if `still` holds then. */
  const deliver = (counts: StatusCounts | null, still: () => boolean): void => {
    void document.fonts.ready.then(() => {
      if (!aborted() && still()) options.onCounts?.(counts);
    });
  };
  /** The day line over the key (ui/map-day-host.ts), loaded with the first day it names. */
  let dayLine: Promise<DayLine | null> | null = null;
  /** The days last handed to it, so the line shows the latest once its code is in. */
  let daysShown: MapDays | null = null;
  /** The days the live lights are for, as the live glow last gave them, for the menu's heading. */
  let liveDays: MapDays | null = null;
  const liveDaysListeners = new Set<() => void>();
  /**
   * Its code, tried for until it comes: without the line, the lights of another day than the
   * visitor's own today say nothing of whose they are. The page never loads again for it.
   */
  const dayLineCode = lateCode(MAP_DAY_FILES, () => import('../ui/map-day-host'), {
    signal,
    wanted: () => daysShown !== null,
    lost: () => undefined,
    patient: true,
  });
  const showDays = (days: MapDays | null): void => {
    daysShown = days;
    if (days === null && dayLine === null) return;
    // Each ask starts its tries again, if they stopped with no days to show.
    const code = dayLineCode();
    dayLine ??= code.then(({ startDayLine }) => {
      if (aborted()) return null;
      const line = startDayLine(document.querySelector<HTMLElement>('.stage') ?? document.body);
      signal.addEventListener('abort', () => {
        line.destroy();
      });
      return line;
    });
    void dayLine.then((line) => {
      line?.show(daysShown);
    });
  };
  /**
   * The later days' rings and key line (ui/later-host.ts), loaded with the first file that
   * lists a later day, once the map is in: a visit with none never loads their code.
   */
  let laterHost: Promise<LaterHost | null> | null = null;
  /** The later days last handed to it, and the filter, so it shows the latest once it is in. */
  let laterShown: { rows: LaterRows | null; filter: MapFilter } = { rows: null, filter: SHOW_ALL };
  const showLater = (rows: LaterRows | null, shownFilter: MapFilter): void => {
    laterShown = { rows, filter: shownFilter };
    if (laterHost === null && (rows === null || rows.days.length === 0)) return;
    laterHost ??= Promise.all([options.map, import('../ui/later-host')]).then(
      ([map, { startLater }]) => {
        if (aborted() || map === undefined) return null;
        const host = startLater(
          document.querySelector<HTMLElement>('.stage') ?? document.body,
          map.map,
        );
        signal.addEventListener('abort', () => {
          host.destroy();
        });
        return host;
      },
      () => {
        // Its code could not load (offline, a deploy in flight): the next file asks again.
        laterHost = null;
        return null;
      },
    );
    void laterHost.then((host) => {
      host?.show(laterShown.rows, laterShown.filter);
    });
  };
  /** The past day the address asks for cannot be shown: live it is, and the address says so. */
  const liveOnly = (): void => {
    if (aborted()) return;
    holdLive(false);
    const url = new URL(location.href);
    url.searchParams.delete('replay');
    history.replaceState(history.state, '', url);
  };
  /** Replay mode's code, with the first replay asked for (app/replay.ts), its files fetched first. */
  const replayCode = codeInTime(REPLAY_FILES, () => import('./replay'), {
    signal,
    ms: DAY_WAIT_MS,
    most: DAY_TRIES,
  });
  /** Replay mode, once its code is in. */
  let replays: Controller | null = null;
  const startReplayMode = ({ startReplays }: Awaited<ReturnType<typeof replayCode.warm>>) =>
    (replays ??= startReplays({
      data,
      glow,
      hold: holdLive,
      filter: () => filter,
      fetch: askedAgain(DAY_WAIT_MS),
      deliver,
      onUpdated: options.onUpdated,
      onReplay: (active, shown) => {
        replayOn = active;
        options.onReplay?.(shown);
        // An open district's panel opens again for the day shown, as a school's does.
        followDistrict();
      },
    }));
  /**
   * Has replay mode do what a past day asked for needs, once its code is in. Where that cannot be
   * had, or not in time, live shows: a link's day holds the live map dark while it waits, which a
   * request that never answers would have it do for as long as the page is open. Code that comes
   * after that changes nothing on the screen.
   */
  const withReplays = async (use: (controller: Controller) => unknown): Promise<void> => {
    const code = await replayCode.wait();
    try {
      if (code === null) liveOnly();
      else await use(startReplayMode(code));
    } catch {
      liveOnly();
    }
  };
  // Any replay= the address holds is read by replay mode's code, which strips one it cannot show.
  // A panel the link opens waits for it, so it opens for the day, never live first.
  const linkedDay =
    askedDay === null ? null : withReplays((controller) => controller.enter(askedDay, 'boot'));
  // Back and Forward: replay mode follows the address, once its code is in if it is loading,
  // and loads for a replay= entry (a reload kept the history). Live alone needs none of it, and
  // an entry without a day, reached while a day still waits for the code, is live at once.
  window.addEventListener(
    'popstate',
    () => {
      if (replays === null && linked() === null) replayCode.end();
      else
        void withReplays((controller) => {
          controller.sync();
        });
    },
    { signal },
  );
  void Promise.all([glow, later]).then(async ([layer]) => {
    if (layer === null || aborted()) return;
    // Every school as dust further out, read from the directory once the map shows it, of the
    // kinds the menu shows.
    layer.dust(dustSource(data));
    layer.showSchools(kindsShown(filter));
    // And the open school's whatever its kind, as its dot.
    const stopSelected = links.subscribe(({ selection }) => {
      layer.select(selection?.kind === 'school' ? selection.id : null);
    });
    signal.addEventListener('abort', stopSelected);
    const started = await startLiveGlow(
      data,
      glow,
      {
        // Live's time and counts reach the page only while no replay is on, checked as each
        // arrives: one heard just before a replay came on never lands over it.
        onShown: (generatedAt) => {
          if (!aborted() && replayOn === null) options.onUpdated?.(generatedAt);
        },
        // Once the page's face has loaded, so the counts are set in the face they keep. One
        // promise, so counts heard later are passed on later.
        onCounts: (counts) => {
          deliver(counts, () => replayOn === null);
        },
        // The day line over the key, in the face it keeps, as the counts; a replay names its own.
        onDays: (days) => {
          liveDays = days;
          for (const listener of [...liveDaysListeners]) listener();
          void document.fonts.ready.then(() => {
            if (!aborted() && (days === null || replayOn === null)) showDays(days);
          });
        },
        // The later days' rings and key line, in the face the key keeps; none while a replay is on.
        onLater: (rows, shownFilter) => {
          void document.fonts.ready.then(() => {
            if (!aborted() && (rows === null || replayOn === null)) showLater(rows, shownFilter);
          });
        },
      },
      filter,
      { held: liveHeld },
    );
    live = started;
    // A change made while it started: the filter, and a replay come on or gone.
    started.filter(filter);
    started.hold(liveHeld);
    if (aborted()) started.stop();
  });

  // Once the map is on screen: installing the worker would otherwise run alongside its start.
  void startServiceWorker(Promise.all([options.map, later]));
  // The screen check, where the address asks for it (?diag=1).
  startDiagnostics();
  // The privacy policy or the terms of use, where the address asks for one (?privacy, ?terms).
  signal.addEventListener('abort', startLegal(), { once: true });
  // The page's canonical address: the open school's or district's own page, else the front page.
  signal.addEventListener('abort', startPageLink(), { once: true });
  // The theme engine (theme/engine.ts), where index.html put on a theme the device keeps, or
  // could not load its style sheet and showed Midnight (THEME_RETRY: the engine tries again), or
  // once another tab keeps one: from then on it follows every change. With Midnight, the page's
  // own CSS, nothing loads.
  const startThemes = (): void => {
    void import('../theme/engine').then(({ themeEngine }) => themeEngine()).catch(() => undefined);
  };
  const root = document.documentElement;
  if (root.hasAttribute('data-theme') || root.hasAttribute(THEME_RETRY)) startThemes();
  else {
    const heard = (event: StorageEvent): void => {
      if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
      window.removeEventListener('storage', heard);
      startThemes();
    };
    window.addEventListener('storage', heard);
  }

  /** The menu, started the first time its button is pressed (ui/menu-host.ts), once it is in. */
  let menu: Menu | null = null;
  /** Whether a press of its button waits for it: it opens once in, however many there were. */
  let menuAsked = false;
  const menuHost = lateCode(MENU_HOST_FILES, () => import('../ui/menu-host'), {
    signal,
    wanted: () => menuAsked,
    patient: true,
  });
  /** What it shows beside About. */
  const menuCode = codeInTime(MENU_FILES, () => import('./menu'), {
    signal,
    ms: MENU_WAIT_MS,
    most: MENU_TRIES,
  });

  signal.addEventListener('abort', () => {
    menu?.destroy();
    taps?.stop();
    live?.stop();
    replays?.stop();
    search.destroy();
    pins.destroy();
    void glow.then((layer) => {
      layer?.remove();
    });
  });

  /**
   * The panel's code and the school records' reader, loaded when a school first opens: kept once
   * in, and while on its way (its code is tried for until it comes). Each ask is a call of its
   * code's, which starts its tries again if they stopped with no panel open (late-code.ts).
   */
  let schoolCode: Promise<{
    source: DetailsSource;
    watch: (watchOptions: WatchOptions) => () => void;
  }> | null = null;
  const loadSchoolCode = (): NonNullable<typeof schoolCode> => {
    const code = formats.then(schoolModule);
    schoolCode ??= code.then((module) => ({
      watch: module.watchSchool,
      source: module.createDetailsSource(data.files),
    }));
    return schoolCode;
  };

  /** The menu's view, read the first time the menu opens. */
  let menuView: Promise<MenuView> | null = null;
  /** Its files; read again, the view asks only for those that got no answer. */
  const menuFetch = keepingAnswers(askedAgain(MENU_WAIT_MS));
  // Clicks on schools, from the moment the map takes input. Until their code is in (it loads
  // on the first click, or once the map is on screen) each is kept, and handed on only if the
  // map has not moved since (map/kept-clicks.ts). A lit school, and a school drawn as dust, is
  // found in the glow's own data, read as each click comes. A tap on several schools zooms in as
  // the map's own flights go.
  let taps: SchoolTaps | null = null;
  const onSchool = options.onSchool;
  if (onSchool !== undefined) {
    let layer: Glow | null = null;
    void glow.then((mounted) => {
      layer = mounted;
    });
    void (options.mapCreated ?? options.map)
      .then(async (map) => {
        if (map === undefined || aborted()) return;
        const kept = keepClicks(map.map);
        const code = Promise.race([options.map.then(() => later), kept.heard]).then(() =>
          lateForLink(SCHOOL_TAPS_FILES, () => import('../map/school-taps')),
        );
        // Kept no longer once the code is in, or cannot be had.
        const clicks = await code.then(
          () => kept.stop(),
          (error: unknown) => {
            kept.stop();
            throw error;
          },
        );
        const { attachSchoolTaps } = await code;
        if (aborted()) return;
        taps = attachSchoolTaps(map.map, {
          lit: () => layer?.lit ?? null,
          dust: () => layer?.specks ?? null,
          onSchool,
          onZoom: (view) => {
            flight = view;
            map.flyTo(view);
          },
          onResume: () => {
            if (flight !== null) map.flyTo(flight);
          },
          // Pressed on, its light too: what its streets need comes before the click.
          onPress: (school) => {
            map.streetsAhead(viewForHit({ kind: 'school', lat: school.lat, lon: school.lon }));
          },
          // Shown picked at once, its ring on the map, its panel's code and record on their way;
          // the ring back on the school open, if any, when the tap turns out to be a double tap.
          onPending: (school) => {
            const open = links.state.selection;
            map.selectSchool(school?.id ?? (open?.kind === 'school' ? open.id : null));
            if (school === null) return;
            void formats.then(schoolPanel);
            void loadSchoolCode()
              .then(({ source }) => source.get(school.id))
              .catch(() => undefined);
          },
          ...(screenNow === undefined ? {} : { area: () => mapInView(screenNow()) }),
        });
        for (const click of clicks) taps.click(click);
      })
      .catch(() => undefined);
  }

  /**
   * The district panel's code and its view's reader, loaded when a district first opens. Each ask
   * is a call of its code's, which starts its tries again if they stopped with no panel open.
   */
  let districtCode: Promise<{
    host: DistrictPanelHost;
    watch: (watchOptions: WatchDistrictOptions) => () => void;
  } | null> | null = null;
  const loadDistrictCode = (): NonNullable<typeof districtCode> => {
    const code = formats.then(() => Promise.all([districtModule(), districtHostModule()]));
    districtCode ??= code.then(
      ([{ watchDistrict }, { startDistrictPanel }]) => {
        if (aborted()) return null;
        const host = startDistrictPanel(
          document.querySelector<HTMLElement>('.stage') ?? document.body,
          {
            onclose: () => {
              links.select(null);
            },
            // A school of its list opens as a pick of it on the map would.
            onschool: ({ id, name, lon, lat }) => {
              if (options.onSchool !== undefined) options.onSchool({ id, name, lon, lat });
              else services.pick({ kind: 'school', id, lon, lat });
            },
            onchange: () => {
              basemap?.controlsChanged();
            },
            link: () => (links.state.selection?.kind === 'district' ? links.shareUrl() : null),
          },
        );
        signal.addEventListener('abort', () => {
          host.destroy();
        });
        districtHost = host;
        return { host, watch: watchDistrict };
      },
      () => {
        // Its code could not load (offline, a deploy in flight): the next district asks again.
        districtCode = null;
        return null;
      },
    );
    return districtCode;
  };
  /** The district the panel shows, for the day shown, and the function that stops reading it. */
  let districtOpen: { id: DistrictId; day: LocalDate | null; stop: () => void } | null = null;
  /** The next district to open takes the focus: a pick's, not a link's. */
  let focusDistrict = false;
  /**
   * The district the address holds: its panel, read and kept current while it is open, for the
   * past day shown, if any; none once the address holds something else.
   */
  const followDistrict = (): void => {
    const selection = links.state.selection;
    const id = districts && selection?.kind === 'district' ? selection.id : null;
    const day = replayOn?.day ?? null;
    if (districtOpen?.id === id && districtOpen.day === day) {
      // A pick of the district already open: its focus request ends here, not on the next one.
      focusDistrict = false;
      return;
    }
    districtOpen?.stop();
    districtOpen = null;
    if (id === null) {
      districtHost?.show(null);
      return;
    }
    let stop: (() => void) | null = null;
    let stopped = false;
    let focus = focusDistrict;
    focusDistrict = false;
    districtOpen = {
      id,
      day,
      stop: () => {
        stopped = true;
        stop?.();
      },
    };
    // The school records' reader the school panel reads with, for what each school of it is.
    void Promise.all([loadDistrictCode(), loadSchoolCode().catch(() => null), linkedDay]).then(
      ([code, school]) => {
        if (code === null || stopped || aborted()) return;
        stop = code.watch({
          files: data.files,
          // Failing where it got no answer: the panel reads it again then.
          directory: async (stamp) => (await (await data.directories())?.read(stamp)) ?? null,
          details: school?.source ?? null,
          id,
          onView: (view) => {
            if (stopped) return;
            code.host.show(view, focus);
            focus = false;
          },
          // The day shown as it opens, if any: it opens again as that changes.
          replay: replayOn,
          early: earlyFor(id),
          later,
          onAnswer,
        });
      },
      () => undefined,
    );
  };
  signal.addEventListener(
    'abort',
    links.subscribe(() => {
      followDistrict();
    }),
  );
  signal.addEventListener('abort', () => {
    districtOpen?.stop();
  });

  const services: Services = {
    searchable: data.files.has(DATA_PATHS.searchIndex),
    pins,
    replay(day, ahead) {
      if (day === null) replays?.exit();
      else if (ahead) void replayCode.warm().then((code) => startReplayMode(code).warm(day));
      else void withReplays((controller) => controller.enter(day, 'push'));
    },
    filter(next) {
      filter = next;
      live?.filter(next);
      replays?.filter(next);
      // The dust too, as the dots.
      void glow.then((layer) => layer?.showSchools(kindsShown(next)));
      // The dots and names, on the map as soon as it takes input (it keeps them for layers to come).
      void (options.mapCreated ?? options.map).then((map) => map?.showSchools(next));
    },
    toggleMenu(button, counts) {
      if (menu !== null) {
        menu.toggle();
        return;
      }
      menuAsked = true;
      void formats.then(menuHost).then(({ startMenu }) => {
        if (!menuAsked || aborted()) return;
        menuAsked = false;
        menu = startMenu({
          button,
          read: () => services.menu(),
          show: (next) => {
            services.filter(next);
          },
          map: () => basemap,
          counts,
          days: () => liveDays,
          onDays: (listener) => {
            liveDaysListeners.add(listener);
            return () => {
              liveDaysListeners.delete(listener);
            };
          },
          replayDay: () => replayOn?.day ?? null,
          replay: (day) => {
            services.replay(day);
          },
          warm: (day) => {
            services.replay(day, true);
          },
        });
        menu.toggle();
      });
    },
    menu() {
      if (menuView === null) {
        const reading = formats
          .then(() => menuCode.wait())
          .then((code) => {
            if (code === null) throw new Error('Snowlight: the code of the menu did not come');
            return code.readMenu(data.files, menuFetch);
          })
          .then((view) => {
            // A day to offer: replay mode's code comes now, so a press on a day waits for its file alone.
            if (view.replays !== null) void replayCode.warm();
            return view;
          });
        menuView = reading;
        // Its code could not be had (offline, a deploy in flight), or a file it reads got no
        // answer: the next open asks again.
        const again = (): void => {
          if (menuView === reading) menuView = null;
        };
        reading.then(({ unread }) => {
          if (unread === true) again();
        }, again);
      }
      return menuView;
    },
    schoolPanel: () => formats.then(schoolPanel).then((module) => module.default),
    areaPanel: () => formats.then(areaPanel).then((module) => module.default),
    searchResults: () => searchResults().then((module) => module.default),
    accountSheet: () => accountSheet().then((module) => module.default),
    watchArea(zip, hint, onView) {
      let stop: (() => void) | null = null;
      let stopped = false;
      Promise.all([loadAreaCode(), loadSchoolCode(), linkedDay]).then(
        ([{ areas: source, watch }, school]) => {
          if (stopped || aborted()) return;
          // The school records' reader the school panel reads with: a row opens what is read.
          stop = watch({
            files: data.files,
            areas: source,
            details: school.source,
            zip,
            hint,
            onView,
            // The day shown as it opens, if any: the page opens it again as that changes.
            replay: replayOn,
          });
        },
        () => {
          if (!stopped) onView(null);
        },
      );
      return () => {
        stopped = true;
        stop?.();
      };
    },
    data,
    lookup: (text) => search.lookup(text),
    openSchool(id) {
      void locate(data, { kind: 'school', id }, search).then(
        (target) => {
          if (target === null || aborted() || !('view' in target)) return;
          services.pick({ kind: 'school', id, lat: target.view.lat, lon: target.view.lon });
        },
        () => undefined,
      );
    },
    async schoolOf(district) {
      const source = await data.directories();
      const directory = await source?.get();
      if (directory === undefined || directory === null) return null;
      const target = directory.districtIndex(district);
      if (target < 0) return null;
      for (let i = 0; i < directory.count; i++) {
        if (directory.district[i] === target) return directory.meta.ids[i] ?? null;
      }
      return null;
    },
    async findZip(zip) {
      const results = await search.lookup(zip);
      const hit = results === null ? null : zipHit(results.zips, zip);
      if (results === null || hit === null) return null;
      return searchOptions(results, options.listId).find((option) => option.hit === hit) ?? null;
    },
    watchSchool(id, hint, onView) {
      let stop: (() => void) | null = null;
      let stopped = false;
      Promise.all([loadSchoolCode(), linkedDay]).then(
        ([{ watch, source }]) => {
          if (stopped || aborted()) return;
          stop = watch({
            files: data.files,
            details: source,
            id,
            hint,
            onView,
            // The day shown as it opens, if any: the page opens it again as that changes.
            replay: replayOn,
            // The districts next door, for the chance section: the directory the glow reads,
            // failing where it got no answer, so the panel reads it again then.
            directory: async (stamp) => (await (await data.directories())?.read(stamp)) ?? null,
            // The school's days this school year, from the season file.
            seasons: true,
            early: earlyFor(id),
            later,
            onAnswer: () => void formats.then(schoolPanel).then(onAnswer, onAnswer),
          });
        },
        () => {
          if (!stopped) onView(null);
        },
      );
      return () => {
        stopped = true;
        stop?.();
      };
    },
    home() {
      search.forget();
      menuAsked = false;
      menu?.close();
      // A flight a pick or a tap set off is over: nothing flies on there, and no area is taken in.
      flight = null;
      const before = links.state;
      links.navigate(EMPTY_STATE);
      const stepped = !sameState(before, EMPTY_STATE);
      // A past day on its way: live at once, with no wait for its code.
      replayCode.end();
      if (replays === null) {
        if (linked() !== null) liveOnly();
        return;
      }
      // A past day on: live again, in the same step where there was one.
      replays.exit(stepped ? 'history' : 'push');
      if (stepped && linked() !== null) liveOnly();
    },
    warmSearch: () => {
      search.warm();
    },
    query: (text) => {
      search.query(text, near());
    },
    pick(hit) {
      // The field names the pick now, and its list is closed.
      search.forget();
      // Every pick is a step of its own, a city too: Back returns to the place before.
      const selection = selectionForHit(hit);
      // A district picked: its panel takes the focus as it shows.
      focusDistrict = selection?.kind === 'district' && districts;
      let view = frame?.(viewForHit(hit), selection) ?? viewForHit(hit);
      try {
        links.navigate({ selection, view });
      } catch {
        // An id a link cannot carry: the step keeps the place alone.
        view = viewForHit(hit);
        links.navigate({ selection: null, view });
      }
      flight = view;
      options.show({ view });
      // A ZIP code's schools, or a district's, once read: the map takes them all in beside its
      // panel, unless someone has moved it or gone somewhere else since.
      let box: Promise<readonly [number, number, number, number] | null>;
      let fitted: (found: readonly [number, number, number, number]) => MapView;
      if (selection?.kind === 'zip' && areas && fit !== undefined) {
        box = areaBox(selection.id);
        fitted = fit;
      } else if (selection?.kind === 'district' && fitDistrict !== undefined) {
        box = locate(data, selection, search).then((target) =>
          target === null || 'view' in target ? null : target.bounds,
        );
        fitted = fitDistrict;
      } else return;
      const going = view;
      // Someone moving the map with their own hands meanwhile keeps it where they put it.
      let handled = false;
      const map = created?.map;
      const onMove = (event: { originalEvent?: unknown }): void => {
        if (event.originalEvent !== undefined) handled = true;
      };
      map?.on('movestart', onMove);
      void box
        .then((found) => {
          const opened = links.state.selection;
          if (found === null || flight !== going || handled || aborted()) return;
          if (opened?.kind !== selection.kind || opened.id !== selection.id) return;
          flight = fitted(found);
          options.show({ view: flight });
        })
        .catch(() => undefined)
        .finally(() => map?.off('movestart', onMove));
    },
  };
  // The mode switch and the other modes (modes/host.ts), in a chunk of its own, as soon as the
  // map takes input: a mode's layer goes on with the map's first frames. With no map (no WebGL,
  // a map that failed) or no host chunk, no other mode can show: the mark the page's head put on
  // the root for one comes off, so Schools' own fallback shows whole, never a page with nothing.
  void options.map.then((map) => {
    if (map === undefined) unmarkMode();
  }, unmarkMode);
  void (options.mapCreated ?? options.map)
    .then(async (map) => {
      await later;
      if (map === undefined || aborted()) return;
      const { startModes } = await lateForLink(MODE_HOST_FILES, () => import('../modes/host'));
      if (aborted()) return;
      startModes({
        map,
        signal,
        closeSchools: () => {
          links.select(null, { replace: true });
        },
      });
    })
    .catch(unmarkMode);
  return services;
}

/**
 * Takes the head's mark for another mode off the root (index.html): Schools shows whole, its
 * layers hidden under the mark with it (map/other-mode.ts), and the later rings look again
 * (map/later-rings.ts hears the mode event). The address stops naming the mode it does not
 * show, so a reload or a shared copy opens what the page shows; the mode kept stays kept.
 */
function unmarkMode(): void {
  const root = document.documentElement;
  if (!root.hasAttribute('data-mode')) return;
  root.removeAttribute('data-mode');
  window.dispatchEvent(new Event('snowlight:mode'));
  try {
    const address = new URL(location.href);
    if (address.searchParams.has('mode')) {
      address.searchParams.delete('mode');
      history.replaceState(history.state, '', address);
    }
  } catch {
    // The address could not change (Safari's write limit): Schools still shows.
  }
}

/**
 * Reads the linked school's or district's own files, which the page's head has asked for, and
 * tells the map where to open: its place clear of its panel, or null where its file does not say.
 * With `there`, the map does open there, and not at a view of the link's own: the street tiles
 * around the place are asked for ahead.
 */
function readOpening(
  opening: Pick<Opening, 'kind' | 'id' | 'file' | 'part' | 'aimAt' | 'take' | 'coded'>,
  frame: Frame | undefined,
  fitDistrict: ((box: readonly [number, number, number, number]) => MapView) | undefined,
  there: boolean,
): EarlySchool & EarlyDistrict {
  const { kind, id, file, part } = opening;
  const code = import('../data/open');
  const tiles = import('./near-tiles');
  tiles.catch(() => undefined);
  const aimAt = (aim: Aim | null): void => {
    opening.aimAt(aim);
    const view = there ? aim?.() : null;
    // Its street tiles are asked for as the map's code comes; without them the map asks.
    if (view) tiles.then((m) => m.askNearTiles(view, opening)).catch(() => undefined);
  };
  /** Null where the code did not come, or the build names no such file. */
  const read = <T>(
    url: string | null,
    how: (module: Awaited<typeof code>, url: string) => Promise<T | null>,
  ): Promise<T | null> =>
    url === null ? Promise.resolve(null) : code.then((m) => how(m, url)).catch(() => null);
  const school = read(kind === 'school' ? file : null, (m, url) => m.readOpenSchool(url, id));
  const district = read(kind === 'district' ? file : null, (m, url) => m.readOpenDistrict(url, id));
  void Promise.all([school, district]).then(([one, all]) => {
    if (one !== null) {
      const view = { lat: one.lat, lon: one.lon, zoom: ZOOM.school };
      aimAt(() => frame?.(view, { kind, id }) ?? view);
      return;
    }
    const box = all?.bounds ?? null;
    aimAt(box === null || fitDistrict === undefined ? null : () => fitDistrict(box));
  });
  return {
    record: school.then((found) => found?.record ?? null),
    district,
    part: read(part, (m, url) => m.readPart(url)),
  };
}

/**
 * A selection the app opened by itself (a link or the pin): go to it once it is placed. A
 * district, where `fitDistrict` gives a view of its schools beside its panel, opens straight
 * there; else the map fits its schools as it goes.
 */
async function goToSelection(
  data: AppData,
  selection: Selection,
  search: SearchController,
  options: BootOptions,
  frame: Frame | undefined,
  fitDistrict?: (box: readonly [number, number, number, number]) => MapView,
): Promise<void> {
  const [target, map] = await Promise.all([locate(data, selection, search), options.map]);
  // Someone moved the map meanwhile, or opened something else: leave it.
  if (target === null || map === undefined || map.moved || options.signal.aborted) return;
  if (options.links.state.selection !== selection) return;
  if (!('view' in target)) {
    // Opened straight there, as a linked school is, with no flight on the way.
    options.show(
      fitDistrict === undefined ? target : { view: fitDistrict(target.bounds), open: true },
    );
    return;
  }
  const view = frame?.(target.view, selection) ?? target.view;
  // A school opens straight at its view, with no flight on the way (Basemap openAt).
  options.show(selection.kind === 'school' ? { view, open: true } : { view });
}
