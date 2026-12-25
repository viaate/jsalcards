<script lang="ts">
  import { readUntil } from '../../app/tries';
  import {
    BLOCK_KEYS,
    airlineName,
    alertName,
    blockChance,
    blockLine,
    dayChance,
    dayName,
    faaAge,
    faaNotRead,
    flightsCopy,
    heroNumber,
    lateFactAt,
    nowChance,
    overLine,
    overSpan,
    roughLine,
    spanWords,
    reasonKind,
    usualFacts,
    usualNote,
    usualValue,
    cellPercent,
    whyFact,
    programLine,
    programName,
    programWhy,
    programBecause,
    faaNotCounted,
    reasonName,
    regionalLine,
    shortDate,
    updated,
    usualChance,
    valueWords,
    faaDayNote,
    liveWait,
    waiverFound,
    waiverNoneMany,
    waiverNotCheckedMany,
    waiverUnclear,
    regionalNames,
    unbroken,
  } from '../../copy-flights';
  import PanelShell from '../../ui/PanelShell.svelte';
  import type { FlightsRoutes } from '../../types/generated';
  import Hero from './Hero.svelte';
  import type { BlockKey, Fact } from '../../copy-flights';
  import RecordBox from './RecordBox.svelte';
  import { dayHero, dayViews, levelOf, localToday } from './chance';
  import type { BlockValue, Level, UsualShare } from './chance';
  import {
    REGIONAL_AIRLINES,
    airportWaivers,
    faaFacts,
    faaLive,
    isStale,
    programsBySeverity,
    faaPrograms,
    freshWaivers,
    programEndClock,
    programEnded,
  } from './data';
  import type { Airport, FlightsFiles, LiveRead, WaiversRead } from './data';

  interface Props {
    code: string;
    airport: Airport | null;
    live: LiveRead | null;
    /** Whether the live file could not be read and none is shown: said so, never as reading. */
    failed: boolean;
    waivers: WaiversRead | null;
    files: FlightsFiles;
    now: number;
    onclose: () => void;
    onsettle: () => void;
  }

  let { code, airport, live, failed, waivers, files, now, onclose, onsettle }: Props = $props();

  /** The day picked; null for the first day with a block left. */
  let picked = $state<number | null>(null);
  let routes = $state<FlightsRoutes | null | undefined>(undefined);

  const zone = $derived(airport?.tz ?? null);
  const entry = $derived(zone === null ? null : (live?.byCode.get(code) ?? null));
  const days = $derived(entry === null || zone === null ? [] : dayViews(entry, zone, now));
  const today = $derived(zone === null ? '' : localToday(zone, now));
  // From the clock, so a file that cannot be read again turns gray as it ages (data.ts isStale).
  const stale = $derived(isStale(live, now));
  const firstLeft = $derived(
    Math.max(
      0,
      days.findIndex((day) => day.blocks.some((block) => !block.over)),
    ),
  );
  const dayIndex = $derived(picked ?? firstLeft);
  const shownDay = $derived(days[dayIndex] ?? null);
  const faaShown = $derived(live !== null && entry !== null && faaLive(live, now));
  /** The line under the FAA card on a day after today: "now" only while the read is live. */
  const dayNote = $derived(
    shownDay === null || shownDay.day === today
      ? null
      : faaDayNote(
          (entry?.programs ?? null) === null || (live?.file.programs_at ?? null) === null
            ? 'none'
            : faaShown
              ? 'live'
              : 'old',
          'airport',
        ),
  );
  const ageMinutes = $derived(live === null ? 0 : (now - live.at) / 60_000);
  const faaMinutes = $derived(
    (live?.file.programs_at ?? null) === null
      ? 0
      : (now - Date.parse(live?.file.programs_at ?? '')) / 60_000,
  );
  const whys = $derived(entry?.why[dayIndex] ?? []);
  /**
   * The times of day still to come on the day shown, the only ones the panel lists: a time that
   * is over is not shown at all.
   */
  const left = $derived(
    shownDay === null
      ? []
      : shownDay.blocks
          .map((block, i) => ({ block, key: BLOCK_KEYS[i] ?? 'early' }))
          .filter(({ block }) => !block.over),
  );
  /** Whether part of the day shown is over already: its table is the rest of today. */
  /**
   * Whether only the time of day in progress is left today: the answer is then for it alone,
   * from now to its end, and there is no table to repeat it.
   */
  const lastLeft = $derived(
    left.length === 1 && shownDay !== null && shownDay.day <= today ? (left[0] ?? null) : null,
  );
  /**
   * The answer's number, or null with no value left: a value the file holds (LR-SF8, no number
   * the files do not hold), the one every time left shows, or else the top one, its times named.
   */
  const hero = $derived(shownDay === null ? undefined : dayHero(shownDay));
  /** The times a number is for, by their keys. */
  const keysOf = (blocks: readonly number[]): BlockKey[] =>
    blocks.map((block) => BLOCK_KEYS[block] ?? 'early');
  /** The times of the day shown that are over: today's table says them once, quietly. */
  const overKeys = $derived(
    shownDay === null ? [] : keysOf(shownDay.blocks.flatMap((block, i) => (block.over ? [i] : []))),
  );
  /** How much of each column left is the usual rate: the one usual note says which (LR-SF8). */
  function shareOf(flags: readonly boolean[]): UsualShare {
    if (flags.length > 0 && flags.every(Boolean)) return 'all';
    return flags.some(Boolean) ? 'part' : 'none';
  }
  const cancelShare = $derived(
    shareOf(
      left.filter(({ block }) => block.cancel !== null).map(({ block }) => block.cancelUsual),
    ),
  );
  const lateValues = $derived(left.filter(({ block }) => block.late !== null));
  const lateShare = $derived(
    lateValues.length === 0 ? null : shareOf(lateValues.map(({ block }) => block.lateUsual)),
  );
  /** The FAA's live program here, said under the answer as now's (LR-F9), never counted in it. */
  const faaNow = $derived(
    live === null || stale || shownDay?.day !== today
      ? []
      : faaFacts(live, entry, null, zone ?? 'UTC', now),
  );
  /**
   * The answer's one note: which numbers shown are the usual rate, by value, on an old file too
   * (LR-SF8; it says FAA delays are not in it); with none usual and an FAA row under a chance, a note
   * under the rows that the chance does not count the FAA (LR-F4).
   */
  const note = $derived(usualNote(cancelShare, lateShare));
  const faaNote = $derived(
    note === null && hero !== undefined && hero !== null && faaNow.length > 0
      ? faaNotCounted(hero.late !== null)
      : null,
  );
  const heroMeaning = $derived.by(() => {
    if (hero === undefined || hero === null || shownDay === null) return '';
    if (lastLeft !== null) return nowChance(lastLeft.key, hero.cancelUsual === 'all');
    const blocks = keysOf(hero.blocks);
    // The cancel number's own flags (LR-SF1): a usual cancel chance is said as the usual rate
    // whatever its late chance is.
    if (hero.cancelUsual === 'all')
      return usualChance(shownDay.day, blocks, hero.rest && shownDay.day === today);
    if (blocks.length === 0) return dayChance(shownDay.day, today, hero.rest);
    return blockChance(shownDay.day, today, blocks);
  });
  /**
   * The delay row's times: none where every time left shows its number, or where they are the
   * headline's own times.
   */
  const lateHours = $derived.by((): string | null => {
    if (hero === undefined || hero === null || hero.lateBlocks.length === 0) return null;
    const same =
      hero.lateBlocks.length === hero.blocks.length &&
      hero.lateBlocks.every((block, i) => hero.blocks[i] === block);
    return same ? null : spanWords(keysOf(hero.lateBlocks));
  });
  /**
   * The day's first reason the record has a kind for: beside a usual cancel chance the Weather
   * row names it, and the record at the foot says what past days of it did here (LR-SF1).
   */
  const kindWhy = $derived(whys.find((why) => reasonKind(why) !== null) ?? null);
  /** Whether a forecast run was read for the day shown: with none, its forecast is not there yet. */
  const run = $derived(entry !== null && (entry.runs[dayIndex] ?? null) !== null);
  /**
   * The rows under the answer (LR-F18.2): the forecast's reason, then the FAA, then the rest. With
   * any number shown the usual rate in whole or in part, there is no "Why" row: the one usual rule
   * (LR-SF8) says which numbers are usual and what they leave out, and the forecast's weather is
   * said after those rows, as the weather, never as the reason for the usual rate.
   */
  const heroRows = $derived.by((): Fact[] => {
    if (hero === undefined || hero === null) return faaNow;
    // Beside a usual cancel chance the Weather row names the weather the record speaks to.
    const said = hero.cancelUsual === 'all' && kindWhy !== null ? kindWhy : whys[0];
    const reason = said === undefined ? null : reasonName(said);
    // The forecast's other reasons, each once, right after its first: no section repeats them.
    const also = whys.flatMap((why): Fact[] => {
      const name = why === said ? null : reasonName(why);
      return name === null ? [] : [{ label: flightsCopy.facts.also, value: name }];
    });
    const anyUsual = cancelShare !== 'none' || (lateShare ?? 'none') !== 'none';
    // A live FAA program first, right under the headline (LR-F9), after the answer's reasons.
    const lines: Fact[] = [
      ...(anyUsual || reason === null ? [] : [whyFact(reason), ...also]),
      ...faaNow,
    ];
    if (hero.late !== null) lines.push(lateFactAt(hero.late, lateHours));
    lines.push(...usualFacts({ cancel: cancelShare, late: lateShare, run, reason }));
    if (anyUsual && reason !== null) lines.push(...also);
    // A calm forecast, said once as a row: the reasons' section shows only with more to say.
    if (whys.length === 0 && run)
      lines.push({ label: flightsCopy.facts.weather, value: flightsCopy.why.calm });
    return lines;
  });
  /**
   * Whether every FAA program in force here is a row under the answer already: the FAA card
   * then keeps its title, its cause and its age, and does not say the program again.
   */
  const faaRowed = $derived.by(() => {
    if (live === null || entry === null || faaNow.length === 0) return false;
    const said = new Set(faaNow.map((fact) => fact.value));
    const inForce = faaPrograms(live, entry, now).filter((program) => !programEnded(program, now));
    return (
      inForce.length > 0 &&
      inForce.every((program) =>
        said.has(programLine(programName(program.program) ?? '', program.minutes)),
      )
    );
  });
  /**
   * The reasons as a section of their own only on an old file: its own, in gray, with its age;
   * never a heading with nothing under it, where the old file names no reason for the day.
   */
  const whyShown = $derived(stale && whys.some((why) => reasonName(why) !== null));
  /**
   * The reasons' heading: beside a number that is the usual rate in whole or in part they are the
   * forecast's weather, never the reason for that number (LR-SF8), so not headed "Why".
   */
  const whyTitle = $derived(
    hero !== undefined && hero !== null && hero.usual !== 'none'
      ? flightsCopy.why.forecastTitle
      : flightsCopy.why.title,
  );
  /**
   * The values' columns: a bar only beside a forecast value that shows risk (a usual value is
   * plain gray words, a low one plain words), so a column with no bar keeps no room for one.
   */
  function levelAt(block: BlockValue, late: boolean): Level | null {
    const value = late ? block.late : block.cancel;
    if (stale || value === null || (late ? block.lateUsual : block.cancelUsual)) return null;
    return late ? levelOf(0, value) : levelOfCancel(value);
  }
  /** Whether the table of times shows: not with only the time in progress left (the answer's). */
  const tableShown = $derived(left.length > 0 && (lastLeft === null || stale));
  /** Its quiet first row over the times already over today: "Already over" | "5 am to 9 pm". */
  const overShown = $derived(tableShown && overKeys.length > 0);
  /**
   * The rough day line (flights spec D6), a forecast only: a rough day chance that is the usual
   * rate is never said, nor one on an old file.
   */
  const rough = $derived(entry?.rough[dayIndex] ?? null);
  const roughUsual = $derived(entry !== null && (entry.rough_usual & (1 << dayIndex)) !== 0);
  const roughShown = $derived(!stale && rough !== null && !roughUsual);
  const barred = $derived(
    [false, true].map((late) =>
      left.some(({ block }) => {
        const level = levelAt(block, late);
        return level !== null && level !== 'low';
      }),
    ),
  );

  $effect(() => {
    const asked = code;
    routes = undefined;
    picked = null;
    return readUntil(
      () => files.routes(asked),
      (read) => (routes = read),
    );
  });

  /** The airlines that usually fly from here, the busiest first; null before the routes are read. */
  const flying = $derived.by(() => {
    const month = routes?.months[0];
    if (month === undefined) return null;
    const counts: Record<string, number> = {};
    for (const flight of month.flights) counts[flight.carrier] = (counts[flight.carrier] ?? 0) + 1;
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([airline]) => airline);
  });
  /**
   * The airlines whose waivers are told (W8): each that usually flies from here, an airline the
   * waivers file does not list named as not checked, never left out; the waivers file's own list
   * before the routes are read. Regional airlines fly under a bigger one's name (W4), which the
   * files do not carry, so they get a line of their own.
   */
  /** The waivers file while it may say anything: missing or old, the card is not shown. */
  const shownWaivers = $derived(freshWaivers(waivers, now));
  const airlines = $derived(
    shownWaivers === null
      ? []
      : flying === null
        ? [...shownWaivers.airlines.keys()]
        : flying.filter((airline) => !REGIONAL_AIRLINES.has(airline)),
  );
  const regionals = $derived(
    regionalNames((flying ?? []).filter((airline) => REGIONAL_AIRLINES.has(airline))),
  );
  const waiverLines = $derived(
    shownDay === null || shownWaivers === null
      ? null
      : airportWaivers(shownWaivers, airlines, airlineName, code, shownDay.day, now),
  );

  /** A value's words, with the level its bar's color shows where it has one (LR-F15.2). */
  function cellWords(value: number | null, usual: boolean, level: (v: number) => Level): string {
    if (value === null) return flightsCopy.noForecast;
    return valueWords(value, usual, stale || usual ? null : level(value));
  }

  function rowLabel(block: BlockValue, key: (typeof BLOCK_KEYS)[number]): string {
    return blockLine(
      key,
      cellWords(block.cancel, block.cancelUsual, levelOfCancel),
      cellWords(block.late, block.lateUsual, (late) => levelOf(0, late)),
    );
  }

  /** A block's color by its cancel chance alone, from the whole percent it shows (LR-F15.1). */
  function levelOfCancel(cancel: number): 'low' | 'delay' | 'cancel' {
    return levelOf(cancel, 0);
  }
</script>

<PanelShell label={airport?.name ?? code} shows={`airport:${code}`} {onclose} {onsettle}>
  {#snippet head()}
    <p class="fl-kind fl-pair">
      <span>{code}</span>{#if airport !== null}<span>{airport.city}, {airport.state}</span>{/if}
    </p>
    <h2 class="fl-name">{airport?.name ?? code}</h2>
  {/snippet}

  {#if live === null}
    <p class="fl-note">{liveWait(failed)}</p>
  {:else if entry === null || shownDay === null}
    <p class="fl-note">{flightsCopy.live.notRead}</p>
  {:else}
    <!-- The day first, so the picker sits over everything it changes. -->
    <div class="fl-chips" role="group" aria-label={flightsCopy.dayGroup}>
      {#each days as day (day.index)}
        <button
          type="button"
          class="fl-chip"
          aria-pressed={day.index === dayIndex}
          onclick={() => (picked = day.index)}>{dayName(day.day, today, stale)}</button
        >
      {/each}
    </div>

    <!--
      The answer, as Schools' chance: a number the file holds for the time left (LR-F9), the usual
      rate said as the usual rate in its own line and in one plain note; an old file's age and no
      number at all.
    -->
    {#if stale}
      <Hero number={null} meaning={updated(ageMinutes, true)} old {note} testid="flights-answer" />
    {:else if hero === undefined || hero === null}
      <Hero
        number={null}
        meaning={shownDay.day > today ? flightsCopy.noForecastDay : flightsCopy.noValueLeft}
        rows={heroRows}
        {note}
        testid="flights-answer"
      />
    {:else}
      <Hero
        number={heroNumber(hero.cancel)}
        meaning={heroMeaning}
        rows={heroRows}
        {note}
        after={faaNote}
        testid="flights-answer"
      />
    {/if}

    <!--
      The times of day still to come, each with a departure's chance of a cancel and of leaving
      45+ min late. A time that is over is not listed; with only the time in progress left, the
      answer above is that time's, and no table repeats it.
    -->
    <ul class="sr-only" aria-label={shortDate(shownDay.day)}>
      {#if overShown}<li>{overLine(overSpan(overKeys))}</li>{/if}
      {#each left as { block, key } (key)}
        <li>{rowLabel(block, key)}</li>
      {/each}
    </ul>
    {#if tableShown}
      <div
        class="fl-blocks fl-block"
        class:is-old={stale}
        data-testid="flights-blocks"
        aria-hidden="true"
      >
        <span class="fl-col fl-col-when"
          >{overShown
            ? stale
              ? flightsCopy.timesLeft
              : flightsCopy.restOfToday
            : flightsCopy.timeOfDay}</span
        >
        <span class="fl-col">{flightsCopy.cancel}</span>
        <span class="fl-col">{flightsCopy.facts.late}</span>
        {#if overShown}
          <span class="fl-over-row" data-testid="flights-over"
            ><span>{flightsCopy.alreadyOver}</span><span>{overSpan(overKeys)}</span></span
          >
        {/if}
        {#each left as { block, key } (key)}
          <span class="fl-when"
            ><span>{flightsCopy.blocks[key]}</span><span>{flightsCopy.blockHours[key]}</span></span
          >
          {#each [false, true] as late (late)}
            {@const value = late ? block.late : block.cancel}
            {@const usual = late ? block.lateUsual : block.cancelUsual}
            {@const level = levelAt(block, late)}
            {#if value === null}
              <span class="fl-value is-none">{flightsCopy.noForecast}</span>
            {:else}
              <span class="fl-value" class:is-usual={usual} data-level={level ?? undefined}>
                {usual && (late ? lateShare : cancelShare) === 'part'
                  ? usualValue(value)
                  : cellPercent(value)}
                <!-- A bar only beside a value with some or high risk, its track with it; any other
                     value in a column with bars keeps the bar's room empty, so the values align and
                     no empty track reads as a zero bar. -->
                {#if barred[late ? 1 : 0] && level !== null && level !== 'low'}
                  <span class="fl-bar"
                    ><span style:width="max(10px, {Math.min(100, value / 5)}%)"></span></span
                  >
                {:else if barred[late ? 1 : 0]}
                  <span class="fl-bar-room"></span>
                {/if}
              </span>
            {/if}
          {/each}
        {/each}
      </div>
    {/if}
    {#if roughShown && rough !== null}
      <p class="fl-note fl-rough" data-testid="flights-rough">
        {roughLine(rough, shownDay.day, today)}
      </p>
    {/if}

    {#if whyShown}
      <!-- An old file's reasons are its own, never now's: in gray; the headline says its age. -->
      <section class="fl-block" aria-label={whyTitle} data-testid="flights-why">
        <h3 class="fl-heading">{whyTitle}</h3>
        {#each whys as why, i (i)}
          {@const name = reasonName(why)}
          {#if name !== null}<p class="fl-note">{name}</p>{/if}
        {/each}
      </section>
    {/if}

    <!-- Good to know: the FAA now, weather alerts and waivers, each with its time. -->
    <div class="fl-cards fl-cards-apart">
      <div class="fl-card" data-testid="flights-faa">
        <!-- "FAA now" once: where a row under the answer says it, the card is the FAA's. -->
        <p class="fl-card-title">
          {faaShown && faaNow.length === 0 ? flightsCopy.faa.title : flightsCopy.faa.titleOld}
        </p>
        {#if entry.programs === null || live.file.programs_at === null}
          <p class="fl-text">{unbroken(faaNotRead(stale ? ageMinutes : null))}</p>
        {:else if !faaShown}
          <!-- Read, but past its limit: what it said, in gray with its age, never as now (D7). -->
          {#each entry.programs.length === 0 ? [null] : programsBySeverity(entry.programs) as program, i (i)}
            <p class="fl-note" data-testid="flights-faa-old">
              {program === null
                ? flightsCopy.faa.none
                : programLine(programName(program.program) ?? '', program.minutes)}
            </p>
          {/each}
          <p class="fl-note">{faaAge(faaMinutes, true)}</p>
        {:else if entry.programs.length === 0}
          <p class="fl-text">{flightsCopy.faa.none}</p>
          <p class="fl-small">{faaAge(faaMinutes, false)}</p>
        {:else}
          {#each faaPrograms(live, entry, now) as program, i (i)}
            {@const ended = programEnded(program, now)}
            {@const why = programWhy(program.why)}
            <!-- A program a row says already is named again only with no cause to give, so the
                 card is never left with its title and age alone. -->
            {#if ended || !faaRowed || why === null}
              <p class="fl-text">
                {programLine(
                  programName(program.program) ?? '',
                  program.minutes,
                  ended ? programEndClock(program, zone ?? 'UTC') : null,
                )}
              </p>
            {/if}
            {#if why !== null}<p class="fl-small">
                {ended || !faaRowed ? why : programBecause(programName(program.program) ?? '', why)}
              </p>{/if}
          {/each}
          <p class="fl-small">{faaAge(faaMinutes, false)}</p>
        {/if}
        {#if dayNote !== null}<p class="fl-small">{dayNote}</p>{/if}
      </div>
      {#if entry.alerts !== null && entry.alerts.length > 0 && !stale}
        <div class="fl-card">
          <p class="fl-card-title">{flightsCopy.alerts.title}</p>
          {#each entry.alerts as alert, i (i)}
            <p class="fl-text">{alertName(alert)}</p>
          {/each}
        </div>
      {/if}
      <!-- The airlines' waivers only from a waivers file read lately: with none, or an old one,
           no card at all, so nothing is said as checked "just now" that was not. -->
      {#if waiverLines !== null && (airlines.length > 0 || regionals.length > 0)}
        <div class="fl-card" data-testid="flights-waivers">
          <p class="fl-card-title">{flightsCopy.waiver.title}</p>
          {#each waiverLines.found as line, i (i)}
            {#if line.state === 'waiver'}
              <p class="fl-text">
                {unbroken(waiverFound(line.airline, code, shownDay.day, line.minutes))}
              </p>
            {/if}
          {/each}
          {#each waiverLines.unclear as line, i (i)}
            {#if line.state === 'unclear'}
              <p class="fl-text">{unbroken(waiverUnclear(line.airline, line.minutes))}</p>
            {/if}
          {/each}
          {#if waiverLines.none.length > 0}
            <p class="fl-text">
              {unbroken(
                waiverNoneMany(waiverLines.none, code, shownDay.day, waiverLines.noneMinutes),
              )}
            </p>
          {/if}
          {#if waiverLines.notChecked.length > 0}
            <p class="fl-text">{waiverNotCheckedMany(waiverLines.notChecked)}</p>
          {/if}
          {#if regionals.length > 0}
            <p class="fl-small">{regionalLine(regionals)}</p>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  <RecordBox {code} {files} />
</PanelShell>

<style>
  /* Apart from the day's table above, as the table is from the answer. */
  .fl-cards-apart {
    margin-top: var(--section, 20px);
  }

  .is-old :global(.fl-value) {
    color: var(--text-3);
  }
</style>
