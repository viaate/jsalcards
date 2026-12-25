<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import type { Component } from 'svelte';
  import type { Attachment } from 'svelte/attachments';

  import type {
    AreaHint,
    AreaSchoolView,
    AreaView,
    NearbyView,
    SchoolHint,
    SchoolHit,
    SchoolView,
    SearchOption,
    ReplayBar,
    Services,
    StatusCounts,
    Target,
  } from './app/boot';
  import type { Accounts } from './account/boot';
  import { apiRoot } from './account/config';
  import type { AccountState, AccountStore, SheetView } from './account/session';
  import BOOT_FILES from 'virtual:snowlight/files/boot';

  import { lateFiles, lateFormats } from './app/late-formats';
  import { mapLost } from './app/map-lost';
  import { grantedPlace, opensNearby } from './app/nearby';
  import { STATUS_KEYS, copy, shellFormat } from './copy';
  import type { Opening } from './app/opening';
  import type { Basemap, MapView, Place } from './map/basemap';
  import { askAgain, tellLost } from './map/basemap/ask-again';
  import { loadBasemap } from './map/basemap/load';
  import type { Glow } from './map/glow-mount';
  import { markStep, yieldToMain } from './map/basemap/steps';
  import { afterFirstPaint } from './shell/paint';
  import { retireStill } from './shell/still';
  import { THEME_EVENT } from './theme/event';
  import { lateUrlStore } from './state/late-url-store';
  import type { LateUrlStore } from './state/late-url-store';
  import { pinnedSchool } from './state/pin';
  import type { Selection, UrlState } from './state/url';
  import type { LocalDate, SchoolId, UtcInstant } from './types/generated';

  interface Props {
    /** The inline still from index.html, handed over by main.ts. */
    still?: SVGSVGElement | null;
    /** Text typed into the static search field before the app started. */
    initialQuery?: string;
  }

  interface ResultsProps {
    id: string;
    options: readonly SearchOption[];
    active: number;
    onpick: (option: SearchOption) => void;
    onactive: (index: number) => void;
  }

  interface UpdateTimeProps {
    generatedAt: UtcInstant;
    drawn?: number;
  }

  interface DetailProps {
    view: SchoolView;
    pinned: boolean;
    onclose: () => void;
    onpin: () => void;
    link?: (() => string | null) | undefined;
    onnearby?: (school: NearbyView) => void;
    onsettle?: () => void;
    element?: HTMLElement | undefined;
    back?: { readonly label: string; readonly onback: () => void } | null;
  }

  interface AreaProps {
    view: AreaView;
    onclose: () => void;
    onschool: (school: AreaSchoolView) => void;
    onsettle?: () => void;
    element?: HTMLElement | undefined;
  }

  interface SheetProps {
    store: AccountStore;
    view: SheetView;
    pinnedId: string | null;
    onview: (view: SheetView) => void;
    onclose: () => void;
    onschool: (id: string) => void;
  }

  interface AdminProps {
    store: AccountStore;
    services: () => Promise<Services | null>;
    onclose: () => void;
  }

  let { still = null, initialQuery = '' }: Props = $props();

  /** The accounts API this build talks to, or null: no account controls (account/config.ts). */
  const API_ROOT = apiRoot();
  /** The account controls, once the API has answered; null without them. */
  let accounts = $state<Accounts | null>(null);
  let accountState = $state<AccountState | null>(null);
  let Sheet = $state<Component<SheetProps> | null>(null);
  let sheetView = $state<SheetView | null>(null);
  let Admin = $state<Component<AdminProps> | null>(null);
  /** The admin view is asked for (?admin, or the menu); it shows only to the admin. */
  let adminWanted = $state(false);
  const adminShown = $derived(adminWanted && accountState?.user?.role === 'admin');

  const LIST_ID = 'search-results';

  let stageElement = $state<HTMLElement>();
  let mapElement = $state<HTMLDivElement>();
  let frameElement = $state<HTMLDivElement>();
  let inputElement = $state<HTMLInputElement>();
  let headerElement = $state<HTMLElement>();

  let query = $state(untrack(() => initialQuery));
  /** The newest text's results, or null when there are none to show. */
  let options = $state<readonly SearchOption[] | null>(null);
  /**
   * The highlighted option, which Enter picks, or -1. New results highlight
   * their first option, the best match, so Enter alone goes there and the
   * first Down moves on to the next. New text highlights none until its own
   * results come (runSearch): the list meanwhile still shows the text
   * before's, and Enter picks none of them.
   */
  let active = $state(-1);
  let focused = $state(false);
  /** Escape hides the list until the text changes. */
  let dismissed = $state(false);
  /** The results list, loaded with the search index on first focus. */
  let Results = $state<Component<ResultsProps> | null>(null);
  /** When the live file the map shows was made; null until one is shown. */
  let updatedAt = $state<UtcInstant | null>(null);
  /** The update time, loaded with the first live file shown. */
  let UpdateTime = $state<Component<UpdateTimeProps> | null>(null);
  /** The past day the map shows, and the bar naming it in the update time's place; null for live. */
  let replay = $state<{ day: LocalDate; bar: ReplayBar } | null>(null);
  /** How many schools the map lights in each status, by status code; null while none is lit. */
  let counts = $state<StatusCounts | null>(null);
  /**
   * How many times a theme has gone on in another face than the last
   * (theme/event.ts THEME_EVENT: Snowball's, or back from it). Each time, the
   * key and the update time (or the replay bar), whose words the new face
   * sets narrower or wider, are drawn anew in it, as new counts draw a new
   * key: so no word on the page is seen to move (a layout shift). A theme in
   * the same face changes colors alone and draws nothing anew.
   */
  let themed = $state(0);
  /** The name the field shows for the last pick, until the text changes. */
  let pickedName: string | null = null;
  /** True while the phone is asked where it is. */
  let locating = $state(false);
  /** What the address opens: a school's panel shows while it holds one. */
  let selection = $state<Selection | null>(null);
  /** The open school's panel, loaded the first time a school opens. */
  let Detail = $state<Component<DetailProps> | null>(null);
  /** The open school's view; null while none is open, or for an id with no school. */
  let schoolView = $state<SchoolView | null>(null);
  let detailElement = $state<HTMLElement>();
  /** The pinned school, once the pin is read. */
  let pinnedId = $state<SchoolId | null>(null);
  /** What the last pick knew about the school it opened, shown until its record is read. */
  let pickedHint: SchoolHint | null = null;
  /** The open ZIP code's panel, loaded the first time a ZIP code opens. */
  let Area = $state<Component<AreaProps> | null>(null);
  /** The open ZIP code's view; null while none is open, or for a ZIP code with no area. */
  let areaView = $state<AreaView | null>(null);
  /** What the last pick knew about the ZIP code it opened, shown until its area is read. */
  let pickedArea: AreaHint | null = null;
  /** A school a row of an area's list opened, and that area: the school's panel goes back to it. */
  let cameFrom = $state<{ id: string; zip: string; label: string; pushed: boolean } | null>(null);
  /** Whether the panel takes focus when it shows: after a pick, not for a link or the pin. */
  let focusPanel = false;
  /** The address store from mount on; its code comes after the page's first script. */
  let urls: LateUrlStore | undefined;
  /** Whether a link can be shared: the address store's code is in. */
  let shareable = $state(false);
  /** Settles once the formatters are in (app/late-formats.ts): the update time's code waits for it. */
  let formats: Promise<void> = Promise.resolve();

  const schoolId = $derived(selection?.kind === 'school' ? selection.id : null);
  const zipId = $derived(selection?.kind === 'zip' ? selection.id : null);

  const expanded = $derived(
    focused && !dismissed && Results !== null && options !== null && query.trim() !== '',
  );
  const listed = $derived(expanded && options !== null && options.length > 0);

  let basemap: Basemap | undefined;
  /** Where to go once the map exists, for a result picked before it did. */
  let pendingTarget: Target | null = null;
  /** The viewer's place, found before the map existed: their area is its home view. */
  let pendingNear: Place | null = null;
  /** The rest of the app (search, data, glow, offline), loaded after the first paint. */
  let services: Promise<Services | null> = Promise.resolve(null);

  /** The map, once its first frame is up, and the glow layer on it (null when it could not load). */
  interface MapParts {
    basemap: Basemap;
    glow: Glow | null;
  }

  /** Each status's mark in the key, by status code (index.html draws them as the map does). */
  const GLYPHS = ['is-closed', 'is-delayed', 'is-remote', 'is-early-dismissal'] as const;

  /** The page's controls over the map, which its labels keep clear of (the results list aside). */
  const CONTROLS =
    '.wordmark, .search, .menu-button, .account, .updated, .legend, .map-day, .later-key, .locate, .detail, .menu';

  /**
   * Loads MapLibre after the first paint and hands the view over from the
   * still to the WebGL map. At the national view the map draws the still's
   * own lines, and the still fades out over them once the map is up. Anywhere
   * else (a link's view, the viewer's own area) the still goes at once, in
   * the frame the map first shows, so the country is never laid over a
   * street. If the map cannot start (no WebGL), the still simply stays. A
   * link's view opens at the nearest view the map allows on this screen. A
   * phone with nothing linked or pinned opens over its viewer's area when
   * they have already let the site know where they are (app/nearby.ts), read
   * while MapLibre loads. The glow layer's code loads alongside MapLibre's,
   * and the layer goes on with the map's style, so it never makes the map
   * draw its first frames again. `onCreated` hears the map as soon as it
   * takes input, before its first frame is up.
   */
  async function startMap(
    signal: AbortSignal,
    links: LateUrlStore,
    onCreated: (map: Basemap) => void,
    opening: Opening | undefined,
  ): Promise<MapParts | undefined> {
    // A function, so each check reads the signal afresh after an await.
    const aborted = (): boolean => signal.aborted;
    await afterFirstPaint();
    // A link's answer comes before any of the map's code (app/opening.ts).
    await opening?.answered;
    if (aborted() || mapElement === undefined || frameElement === undefined) return;
    const container = mapElement;
    const frame = frameElement;
    const stage = stageElement;
    let handedOver = false;
    /** The still goes: faded out over the same lines at the national view, at once anywhere else. */
    const handOver = (national: boolean): void => {
      if (handedOver || still === null) return;
      handedOver = true;
      retireStill(still, { fade: national });
      markStep('map-takeover');
    };
    let map: Basemap;
    let glow: Glow | null = null;
    /** Where the address went while the map was being created, if not the view it took. */
    let missed: MapView | null | undefined;
    try {
      const loading = Promise.all([
        loadBasemap(opening?.aim).catch(mapLost),
        // The map waits on it, so it is asked for again twice only.
        askAgain(() => import('./map/glow-mount'), 2).catch(() => null),
      ]);
      // Held until it is awaited below: a download that fails at once is not left unhandled.
      loading.catch(() => undefined);
      // Reading the pin opens the site's storage, a wait of its own: once the downloads are going.
      await yieldToMain();
      // Created only once the first try for the address store has settled: a link's view first.
      await links.tried;
      // An unread address may hold a link: the map opens on the country then, not their area.
      const linked =
        !links.read ||
        links.state.view !== null ||
        links.state.selection !== null ||
        pinnedSchool() !== null;
      const [[factory, glowCode], near] = await Promise.all([
        loading,
        linked || !opensNearby(frame) ? null : grantedPlace(),
      ]);
      markStep('map-loaded');
      // Evaluating MapLibre and creating the map are each sizable; keep them in separate tasks.
      await yieldToMain();
      if (aborted()) return;
      const view = links.state.view;
      const open = (await opening?.place(links)) ?? null;
      // Back, or a link read late, while the map is created with `view`: the map goes there next.
      const brought: UrlState[] = [];
      const stopBringing = links.subscribe((state, origin) => {
        if (origin === 'history' || origin === 'address') brought.push(state);
      });
      try {
        map = await factory.create({
          container,
          frame,
          view,
          open,
          opening,
          near,
          controls: () => stage?.querySelectorAll(CONTROLS) ?? [],
          // Off the national view, the still goes as the map first shows, never over it.
          onReveal: ({ national }) => {
            if (!national) handOver(false);
          },
        });
      } finally {
        stopBringing();
      }
      const since = brought.at(-1);
      missed = since === undefined || since.view === view ? undefined : since.view;
      // Made at a link's place that was left meanwhile (home, Back, closed): the map goes home.
      if (opening?.left(links) && open) missed ??= null;
      if (aborted()) {
        map.destroy();
        return;
      }
      // The map takes input from here: clicks on schools are kept for their code (app/boot.ts).
      onCreated(map);
      try {
        glow = glowCode?.mountGlow(map.map) ?? null;
      } catch {
        // The map is worth showing without its glow.
      }
    } catch (error) {
      console.warn('Snowlight: map unavailable', error);
      return;
    }
    signal.addEventListener('abort', () => {
      map.destroy();
    });
    basemap = map;
    map.selectSchool(schoolId);
    followLinks(map, links, signal, missed);
    if (pendingNear !== null) map.showNear(pendingNear);
    if (pendingTarget !== null) show(pendingTarget);

    // Someone moving the map before it is up shows it at once (index.ts), and the still goes then.
    await map.ready;
    if (!aborted()) handOver(true);
    return { basemap: map, glow };
  }

  /**
   * Keeps the address bar on the view the map shows (none at the national
   * view), and moves the map when Back or Forward brings back another view,
   * or to a link's view read only after the map took its view. `missed` is
   * such a view that came while the map was being created: it goes there
   * first, rather than write the view it was created with over it.
   */
  function followLinks(
    map: Basemap,
    links: LateUrlStore,
    signal: AbortSignal,
    missed?: MapView | null,
  ): void {
    const record = (): void => {
      // A flight waiting at its stop is on its way: the address keeps where it is going.
      if (map.flightStopped) return;
      links.setView(map.national ? null : map.view);
    };
    if (missed !== undefined) map.goTo(missed);
    // A link outside this screen's limits opened at the nearest allowed view: write that one.
    record();
    map.map.on('moveend', record);
    const stop = links.subscribe((state, origin) => {
      if (origin === 'history' || origin === 'address') map.goTo(state.view);
    });
    signal.addEventListener('abort', stop);
  }

  /** Moves the map to a place, or keeps it for when the map exists. */
  function show(target: Target): void {
    if (basemap === undefined) {
      pendingTarget = target;
      return;
    }
    pendingTarget = null;
    if (!('view' in target)) basemap.fitBounds(target.bounds, { maxZoom: target.maxZoom });
    // A school the app opens on by itself opens straight there; anything else is flown to.
    else if (target.open === true) basemap.openAt(target.view);
    else basemap.flyTo(target.view);
  }

  function runSearch(text: string): void {
    dismissed = false;
    active = -1;
    if (text.trim() === '') options = null;
    void services.then((app) => {
      app?.query(text);
    });
  }

  function onFocus(): void {
    focused = true;
    // Someone typing keeps the field: a panel picked before that comes in late leaves it alone.
    focusPanel = false;
    // Coming back to the field shows its results again, even ones Escape hid.
    dismissed = false;
    void services.then((app) => {
      if (app?.searchable !== true) return;
      app.warmSearch();
      if (Results === null) {
        void app.searchResults().then((list) => {
          Results = list;
        });
      }
      if (query.trim() !== '' && options === null) runSearch(query);
    });
  }

  function pick(option: SearchOption): void {
    if (option.hit.kind === 'school' || option.hit.kind === 'zip') focusOpened(option.hit.id);
    inputElement?.blur();
    go(option.hit, option.name, option.sub);
  }

  /**
   * What a pick does, for a result or for a school opened from the nearby
   * list or the map: the field shows its name, the list closes, and it opens
   * as a step of its own, the map going there (Services.pick).
   */
  function go(hit: Parameters<Services['pick']>[0], name: string, sub: string): void {
    query = name;
    pickedName = name;
    options = null;
    active = -1;
    if (hit.kind === 'school') pickedHint = { id: hit.id, name, sub };
    if (hit.kind === 'zip') pickedArea = { zip: hit.id, sub };
    void services.then((app) => {
      app?.pick(hit);
    });
  }

  /**
   * After a pick, a school's or a ZIP code's panel takes the focus: once it
   * shows, or at once when it shows that one already.
   */
  function focusOpened(id: string): void {
    if (id === schoolView?.id || id === areaView?.zip)
      detailElement?.focus({ preventScroll: true });
    else focusPanel = true;
  }

  // The school the address holds: its view, read and kept current while it is open.
  $effect(() => {
    const id = schoolId;
    // Opened again for a past day, or for live again.
    const day = replay?.day ?? null;
    schoolView = null;
    basemap?.selectSchool(id);
    if (id === null) return;
    let stop: () => void = () => undefined;
    let cancelled = false;
    const hint = untrack(() => pickedHint);
    void services.then((app) => {
      if (cancelled || app === null) return;
      stop = app.watchSchool(
        id,
        hint,
        (view) => {
          if (!cancelled) schoolView = view;
        },
        day,
      );
      // The panel's code, which comes with the first school (app/boot.ts).
      void app.schoolPanel().then((panel) => {
        Detail = panel;
      });
    });
    return () => {
      cancelled = true;
      stop();
    };
  });

  // The ZIP code the address holds: its area's view, read and kept current while it is open.
  $effect(() => {
    const zip = zipId;
    const day = replay?.day ?? null;
    areaView = null;
    if (zip === null) return;
    let stop: () => void = () => undefined;
    let cancelled = false;
    const hint = untrack(() => pickedArea);
    void services.then((app) => {
      if (cancelled || app === null) return;
      stop = app.watchArea(
        zip,
        hint?.zip === zip ? hint : null,
        (view) => {
          if (!cancelled) areaView = view;
        },
        day,
      );
      // The panel's code, which comes with the first ZIP code (app/boot.ts).
      void app.areaPanel().then((panel) => {
        Area = panel;
      });
    });
    return () => {
      cancelled = true;
      stop();
    };
  });

  // Going anywhere but that school or that area: the school's panel no longer goes back to it.
  $effect(() => {
    if (cameFrom !== null && schoolId !== cameFrom.id && zipId !== cameFrom.zip) cameFrom = null;
  });

  /** Opens a school from an area's list, as a pick of it would: its panel goes back to the area. */
  function openFromArea(school: AreaSchoolView): void {
    if (areaView === null) return;
    cameFrom = {
      id: school.id,
      zip: areaView.zip,
      label: areaView.back,
      pushed: urls?.read === true,
    };
    openTapped(school);
  }

  /** Back to the area: the step before, where the pick of the school was one; else the area again. */
  function backToArea(): void {
    const from = cameFrom;
    cameFrom = null;
    if (from === null) return;
    // Its panel takes the focus again, as when it was picked.
    focusPanel = true;
    if (from.pushed && urls?.read === true) history.back();
    else urls?.select({ kind: 'zip', id: from.zip });
  }

  /**
   * Opens a school pressed on the map (its dot, its name or its light) or in a
   * panel's list, as a pick of it would: the same step, the same camera, the
   * same panel, and the focus on it (any click on the map takes it from the
   * search field, and a row goes with the panel it was in).
   */
  function openTapped(school: SchoolHit): void {
    focusOpened(school.id);
    go({ ...school, kind: 'school' }, school.name, '');
  }

  // The panel comes or goes over the map: its labels keep clear of it.
  const panelShown = $derived(
    (Detail !== null && schoolView !== null) || (Area !== null && areaView !== null),
  );
  let panelWasShown = false;
  /** Close or Escape was pressed: the keyboard's place goes to the map as the panel goes. */
  let closing = false;
  $effect(() => {
    if (panelShown === panelWasShown) return;
    panelWasShown = panelShown;
    basemap?.controlsChanged();
    if (closing && !panelShown && document.activeElement === document.body)
      basemap?.map.getCanvas().focus({ preventScroll: true });
    closing = false;
  });

  // After a pick the panel takes focus, so the keyboard goes on from where the pick lands.
  $effect(() => {
    if (!panelShown || detailElement === undefined || !focusPanel) return;
    focusPanel = false;
    detailElement.focus({ preventScroll: true });
  });

  function closePanel(): void {
    closing = true;
    urls?.select(null);
  }

  /**
   * Opens or closes the menu, which the app's services keep: what it shows and
   * what it has the map show (ui/menu-host.ts).
   */
  function toggleMenu(event: MouseEvent): void {
    // The search results give way to it.
    focused = false;
    const button = event.currentTarget as HTMLElement;
    void services.then((app) => {
      app?.toggleMenu(button, () => counts);
    });
  }

  function togglePin(): void {
    const id = schoolId;
    if (id === null) return;
    void services.then((app) => {
      if (app === null) return;
      if (app.pins.school === id) app.pins.unpin();
      else app.pins.pin(id);
    });
  }

  /** The link to the open school, for the panel's Share (`?school=ID`); null while there is none. */
  function schoolLink(): string | null {
    return urls?.read === true && schoolView !== null ? urls.shareUrl() : null;
  }

  function onKeydown(event: KeyboardEvent): void {
    // Keys that confirm or cancel an input method's composition are the input method's.
    if (event.isComposing) return;
    const list = options ?? [];
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        // Down brings back a list Escape hid, as it was.
        if (event.key === 'ArrowDown' && dismissed && query.trim() !== '') {
          event.preventDefault();
          dismissed = false;
          return;
        }
        if (!listed) return;
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        active =
          active < 0 && step < 0 ? list.length - 1 : (active + step + list.length) % list.length;
        const id = list[active]?.id;
        if (id !== undefined) document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
        return;
      }
      case 'Enter': {
        // The highlighted option, never the first of a list still showing the text before's
        // results: those are not for what the field holds (a ZIP code then opens below).
        const option = active < 0 ? undefined : list[active];
        if (listed && option !== undefined) {
          event.preventDefault();
          pick(option);
          return;
        }
        // A ZIP code typed whole opens once search finds it, its results shown or not.
        const zip = query.trim();
        if (!/^\d{5}$/.test(zip)) return;
        event.preventDefault();
        void services
          .then((app) => app?.findZip(zip))
          .then((found) => {
            if (found !== undefined && found !== null && query.trim() === zip) pick(found);
          });
        return;
      }
      case 'Escape':
        // The first Escape hides the list and keeps the text; the next one clears it.
        // Chrome clears a search field on Escape by itself: held back whenever the app acts.
        if (expanded) {
          event.preventDefault();
          dismissed = true;
        } else if (query !== '') {
          event.preventDefault();
          query = '';
          runSearch('');
        }
        return;
    }
  }

  /** "/" anywhere but in a text field goes to the search field, as on most sites with search. */
  function onShortcut(event: KeyboardEvent): void {
    // Escape outside the search field closes an open school or ZIP code.
    if (event.key === 'Escape' && !event.defaultPrevented && (schoolView ?? areaView) !== null) {
      if (event.target instanceof Element && event.target.closest('.search') !== null) return;
      event.preventDefault();
      closePanel();
      return;
    }
    if (event.key !== '/' || event.defaultPrevented || event.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(
        'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
      ) !== null
    ) {
      return;
    }
    if (inputElement === undefined) return;
    event.preventDefault();
    inputElement.focus();
    inputElement.select();
  }

  // The update time appears over the map: its labels keep clear of it.
  $effect(() => {
    if (UpdateTime !== null && updatedAt !== null) basemap?.controlsChanged();
  });

  /** The lit schools are counted: the key shows the counts, and the map's labels keep clear of it. */
  function onCounts(next: StatusCounts | null): void {
    counts = next;
    basemap?.controlsChanged();
  }

  /** A live file is shown, or none is: the update time follows it. */
  function onUpdated(generatedAt: UtcInstant | null): void {
    updatedAt = generatedAt;
    if (generatedAt === null || UpdateTime !== null) return;
    formats
      .then(() => import('./ui/UpdateTime.svelte'))
      .then(
        (module) => {
          UpdateTime = module.default;
        },
        () => undefined,
      );
  }

  /**
   * Asks the phone where it is (the browser asks the person first, this once)
   * and glides the map to their area, which the map then keeps as its home
   * view; with that allowed, the phone opens there from then on
   * (app/nearby.ts). A position off the continental US, or none, leaves the
   * map where it is.
   */
  function locate(): void {
    if (locating || !('geolocation' in navigator)) return;
    locating = true;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        locating = false;
        const place = { lat: coords.latitude, lon: coords.longitude };
        if (basemap === undefined) pendingNear = place;
        else basemap.showNear(place);
      },
      () => {
        locating = false;
      },
      { maximumAge: 10 * 60_000, timeout: 20_000 },
    );
  }

  /**
   * The wordmark's way back to what a first visit opens on: the field cleared
   * and closed, every panel and the menu closed, live again, the address
   * with none of it (Services.home, one history entry), and the map gliding
   * out to its home view in one leg (Basemap showHome). The pinned school
   * stays pinned; the page is not loaded again.
   */
  function goHome(): void {
    query = '';
    pickedName = null;
    pickedHint = null;
    pickedArea = null;
    options = null;
    active = -1;
    dismissed = false;
    focused = false;
    focusPanel = false;
    cameFrom = null;
    inputElement?.blur();
    // A place picked before the map was up goes nowhere now.
    pendingTarget = null;
    // A tap waiting to open a school shows it picked: no longer.
    basemap?.selectSchool(null);
    // The address steps on first, so the map's way out is never written over the entry it leaves.
    void services.then((app) => {
      app?.home();
      basemap?.showHome({ animate: true });
    });
  }

  function clear(): void {
    query = '';
    runSearch('');
    inputElement?.focus();
  }

  /** Opens the account sheet on `view`, its code loaded the first time. */
  function openSheet(view: SheetView): void {
    sheetView = view;
    if (Sheet !== null) return;
    void services
      .then((app) => app?.accountSheet())
      .then((sheet) => {
        if (sheet !== undefined) Sheet = sheet;
      });
  }

  // An account with no username (a v1 one), or one the admin renamed, picks one before anything else.
  $effect(() => {
    if (accountState?.user?.username_required === true && sheetView !== 'username')
      openSheet('username');
  });

  /** A saved school opens on the map as a pick would. */
  function openSaved(id: string): void {
    void services.then((app) => {
      app?.openSchool(id);
    });
  }

  // The admin view's code loads only for the admin, the first time it is asked for.
  $effect(() => {
    if (!adminShown || Admin !== null) return;
    import('./admin/AdminView.svelte').then(
      (module) => {
        Admin = module.default;
      },
      () => undefined,
    );
  });

  /** Moves the still from the static shell into this frame: the same node, never redrawn. */
  const adoptStill: Attachment<HTMLDivElement> = (frame) => {
    if (still !== null) frame.append(still);
  };

  onMount(() => {
    const controller = new AbortController();
    // Asked for once the page has painted, with the map's code and the services, never before.
    const painted = afterFirstPaint();
    const links = lateUrlStore({ after: painted });
    urls = links;
    void links.opens.then(() => {
      shareable = true;
    });
    // The formatters the menu, the panel and the update time word with: never the last to arrive.
    formats = lateFormats({ after: painted, signal: controller.signal });
    // Back and Forward leave the last pick: the field no longer names what the map shows.
    const stopFollowing = links.subscribe((_state, origin) => {
      if (origin !== 'history' || pickedName === null) return;
      if (query === pickedName) {
        query = '';
        runSearch('');
      }
      pickedName = null;
    });
    // A theme goes on in another face: the key and the update time are drawn anew in it, in full
    // view at once.
    // The face, as the root sets it: a theme that sets the words in their own (Snowball) sets
    // their weights and spacing with it (theme/snowball.ts).
    const faceOf = (): string =>
      getComputedStyle(document.documentElement).getPropertyValue('--font-sans');
    let face = faceOf();
    document.addEventListener(
      THEME_EVENT,
      () => {
        const next = faceOf();
        if (next === face) return;
        face = next;
        themed += 1;
        void tick().then(() => {
          for (const element of document.querySelectorAll('.legend .count, .updated')) {
            try {
              for (const animation of element.getAnimations()) animation.finish();
            } catch {
              // No Web Animations here: they fade in again.
            }
          }
        });
      },
      { signal: controller.signal },
    );
    // iOS moves no focus for a tap on the map, so its keyboard would stay up over it.
    mapElement?.addEventListener('click', () => inputElement?.blur(), {
      signal: controller.signal,
    });
    // The map as soon as it takes input; never, for a map that does not come up.
    let created: (map: Basemap) => void = () => undefined;
    const mapCreated = new Promise<Basemap>((resolve) => {
      created = resolve;
    });
    const opening = window.snowlightOpen;
    const started = startMap(controller.signal, links, created, opening);
    const map = started.then((parts) => parts?.basemap);
    const glow = started.then((parts) => parts?.glow ?? null);
    // The app's code once its files have come, each fetched again after a failed download: a
    // module the browser could not download may stay failed for as long as the page is open. A first
    // try that fails is told to the page's head as a failed import was (index.html): another
    // mode's mark comes off, so Schools shows whole meanwhile. An import that fails once they
    // have come is the browser's own request failing: the page loads again, though not twice in
    // a row (index.html).
    services = afterFirstPaint()
      .then(() =>
        Promise.all([
          lateFiles(BOOT_FILES, tellLost).then(() =>
            import('./app/boot').catch(self.snowlightLost),
          ),
          links.tried,
        ]),
      )
      .then(([{ boot }]) => {
        if (controller.signal.aborted) return null;
        return boot({
          links,
          ...(links.read ? {} : { addressOpens: links.opens }),
          formats,
          opening,
          map,
          mapCreated,
          glow,
          signal: controller.signal,
          show,
          // A school opens its panel: the map puts it in the middle of what the panel leaves in
          // view. A tap on several schools zooms them into what the panel, if open, leaves.
          screen: () => ({
            width: window.innerWidth,
            height: window.innerHeight,
            top: headerElement?.getBoundingClientRect().bottom ?? 0,
            panel: detailElement?.getBoundingClientRect(),
          }),
          listId: LIST_ID,
          onResults: (next) => {
            options = next;
            active = next !== null && next.length > 0 ? 0 : -1;
          },
          onUpdated,
          onCounts,
          onReplay: (next) => {
            replay = next;
          },
          onSchool: openTapped,
          sheetOpen: () => sheetView !== null,
        });
      })
      .catch(() => null);
    // The account controls, in a build with an API root, once the page has painted and the API
    // has answered (account/boot.ts): never before, and not at all when it does not answer.
    let stopAccount: () => void = () => undefined;
    if (API_ROOT !== null) {
      // The address as the page opened on, read with the account code: ?admin asks for the admin view.
      const search = location.search;
      void afterFirstPaint()
        .then(() => opening?.near)
        .then(() => import('./account/boot'))
        .then(({ asksForAdmin, startAccounts }) => {
          adminWanted = asksForAdmin(search);
          return startAccounts(API_ROOT, services, controller.signal);
        })
        .then(
          (started) => {
            if (started === null || controller.signal.aborted) return;
            accounts = started;
            stopAccount = started.store.subscribe((next) => {
              accountState = next;
            });
          },
          () => undefined,
        );
    }
    // Subscribed once the app's services are on their way: an open school reads through them.
    const stopSelection = links.subscribe((state) => {
      selection = state.selection;
    });
    let stopPins: () => void = () => undefined;
    void services.then((app) => {
      if (app === null || controller.signal.aborted) return;
      stopPins = app.pins.subscribe((id) => {
        pinnedId = id;
      });
    });
    return () => {
      stopFollowing();
      stopAccount();
      stopSelection();
      stopPins();
      controller.abort();
      links.destroy();
    };
  });
</script>

<svelte:window onkeydown={onShortcut} />

<main class="stage" bind:this={stageElement}>
  <div class="map" bind:this={mapElement}></div>
  <div class="frame" aria-hidden="true" bind:this={frameElement} {@attach adoptStill}></div>
  <header
    class="bar"
    bind:this={headerElement}
    onfocusout={(event) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node) || headerElement?.contains(next) !== true) focused = false;
    }}
  >
    <!-- The wordmark takes them back to what a first visit opens on. -->
    <h1 class="wordmark" data-brand>
      <button class="home" type="button" aria-label={copy.home.label} onclick={goHome}
        >{copy.appName}</button
      >
    </h1>
    <!-- Enter picks a result; it never reloads the page. -->
    <form
      class="search"
      class:has-query={query !== ''}
      role="search"
      onsubmit={(event) => {
        event.preventDefault();
      }}
    >
      <svg class="search-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <circle cx="7" cy="7" r="4.75" />
        <path d="M10.5 10.5l3.5 3.5" />
      </svg>
      <input
        class="search-input"
        type="search"
        name="q"
        bind:this={inputElement}
        bind:value={query}
        placeholder={copy.search.placeholder}
        aria-label={copy.search.placeholder}
        aria-keyshortcuts="/"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listed}
        aria-controls={listed ? LIST_ID : undefined}
        aria-activedescendant={listed ? options?.[active]?.id : undefined}
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="search"
        onfocus={onFocus}
        oninput={() => {
          runSearch(query);
        }}
        onkeydown={onKeydown}
      />
      <span class="search-key" aria-hidden="true">
        <svg viewBox="0 0 12 12" focusable="false"><path d="M7.75 1.75l-3.5 8.5" /></svg>
      </span>
      {#if query !== ''}
        <button class="search-clear" type="button" aria-label={copy.search.clear} onclick={clear}>
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
          </svg>
        </button>
      {/if}
    </form>
    <!--
      The menu: what the map shows today and which schools, the season so far, the track record
      and About. Its two lines cross while it is open, and a dot on it says the map shows less
      than everything.
    -->
    <button
      class="menu-button"
      type="button"
      aria-label={copy.menu.label}
      aria-expanded="false"
      onclick={toggleMenu}
    >
      <span class="menu-lines" aria-hidden="true"></span>
    </button>
    {#if accounts !== null}
      <accounts.Control
        store={accounts.store}
        onopen={openSheet}
        onadmin={() => (adminWanted = true)}
      />
    {/if}
    {#if Results !== null && expanded}
      <Results
        id={LIST_ID}
        options={options ?? []}
        {active}
        onpick={pick}
        onactive={(index) => {
          active = index;
        }}
      />
    {/if}
  </header>
  <!--
    The key to the map's four lights, each mark as the map draws it. Once the
    live file lights schools, each status gives how many the map shows, and a
    status with none dims. New counts draw a new key rather than widen the old
    one's words, and so does a theme going on, so no word on the page is ever
    seen to move (a layout shift).
  -->
  {#key themed}
    {#key counts}
      <ul class="legend" aria-label={copy.legend.label}>
        {#each STATUS_KEYS as key, code (key)}
          {@const count = counts?.[code]}
          <li class:is-none={count === 0}>
            <span class="glyph {GLYPHS[code]}" aria-hidden="true"></span>{copy.status[key]}
            {#if count}<span class="count">{shellFormat.number(count)}</span>{/if}
          </li>
        {/each}
      </ul>
    {/key}
  {/key}
  <button
    class="locate"
    class:is-locating={locating}
    type="button"
    aria-label={copy.map.locate}
    aria-busy={locating}
    onclick={locate}
  >
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M13.25 2.75L2.75 7.1l4.6 1.55 1.55 4.6z" />
    </svg>
  </button>
  {#if replay !== null}
    <replay.bar
      day={replay.day}
      drawn={themed}
      onexit={() => void services.then((app) => app?.replay(null))}
    />
  {:else if UpdateTime !== null && updatedAt !== null}
    <UpdateTime generatedAt={updatedAt} drawn={themed} />
  {/if}
  {#if Detail !== null && schoolView !== null}
    <Detail
      view={schoolView}
      pinned={pinnedId === schoolView.id}
      onclose={closePanel}
      onpin={togglePin}
      link={shareable ? schoolLink : undefined}
      onnearby={openTapped}
      back={cameFrom?.id === schoolView.id ? { label: cameFrom.label, onback: backToArea } : null}
      onsettle={() => basemap?.controlsChanged()}
      bind:element={detailElement}
    />
  {/if}
  {#if Area !== null && areaView !== null}
    <Area
      view={areaView}
      onclose={closePanel}
      onschool={openFromArea}
      onsettle={() => basemap?.controlsChanged()}
      bind:element={detailElement}
    />
  {/if}
  {#if Sheet !== null && sheetView !== null && accounts !== null}
    <Sheet
      store={accounts.store}
      view={sheetView}
      {pinnedId}
      onview={(view) => {
        sheetView = view;
      }}
      onclose={() => {
        sheetView = null;
      }}
      onschool={openSaved}
    />
  {/if}
  {#if Admin !== null && adminShown && accounts !== null}
    <Admin store={accounts.store} services={() => services} onclose={() => (adminWanted = false)} />
  {/if}
  <p class="sr-only" role="status">
    {expanded && options?.length === 0 ? copy.search.noResults : ''}
  </p>
</main>
