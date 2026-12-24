<script lang="ts">
  import { accountFormat, adminCopy } from '../copy-account';
  import {
    BUCKETS,
    COMPARISONS,
    ISSUES,
    MEASURES,
    MODELS,
    PRESETS,
    UNITS,
    addDays,
    better,
    breakdown,
    gapRange,
    leaderWins,
    presetPeriod,
    scoreOf,
    sortRows,
    tooClose,
    type Bucket,
    type CallName,
    type Comparison,
    type IssueFilter,
    type Leaderboard,
    type Measure,
    type Model,
    type Period,
    type Preset,
    type Scored,
    type SortKey,
    type Unit,
  } from './leaderboard';

  interface Props {
    board: Leaderboard;
    /** The viewer's date today (YYYY-MM-DD), which the presets count back from. */
    today: string;
  }

  let { board, today }: Props = $props();

  const copy = adminCopy.winning;
  const measureNames = adminCopy.competitor.trial.measures;
  const PERCENTS: ReadonlySet<Measure> = new Set(['prec50', 'prec90', 'prec99']);
  const CALL_NAMES: readonly CallName[] = ['calls50', 'calls90', 'calls99'];
  const BRIER_KEY: Readonly<Record<Model, SortKey>> = { A: 'brierA', B: 'brierB', C: 'brierC' };

  let preset = $state<Preset>('all');
  let from = $state('');
  let to = $state('');
  let issue = $state<IssueFilter>('both');
  let unit = $state<Unit>('school_day');
  let shown = $state<Comparison>('ab');
  let bucket = $state<Bucket>('day');
  let sortKey = $state<SortKey>('period');
  let descending = $state(true);

  const period = $derived<Period>(
    preset === 'custom'
      ? { from: from === '' ? null : from, to: to === '' ? null : to }
      : presetPeriod(preset, today),
  );
  const heads = $derived(
    COMPARISONS.map((comparison) => {
      const scored = scoreOf(board, comparison, unit, period, issue);
      const range = scored === null ? null : gapRange(board, scored, unit, period, issue);
      return { comparison, scored, range };
    }),
  );
  const empty = $derived(heads.every((head) => head.scored === null));
  const picked = $derived(heads.find((head) => head.comparison === shown)?.scored ?? null);
  const models = $derived(MODELS[shown]);
  const rows = $derived(breakdown(board, shown, unit, period, issue, bucket));
  const sorted = $derived(sortRows(rows, sortKey, descending));

  function pick(next: Preset): void {
    if (next === 'custom' && preset !== 'custom') {
      const current = preset === 'all' ? { from: board.first, to: board.last } : period;
      from = current.from ?? '';
      to = current.to ?? '';
    }
    preset = next;
  }

  function names(comparison: Comparison): string {
    return MODELS[comparison].map((name) => nameOf(name)).join(' · ');
  }

  function nameOf(name: Model): string {
    return name === 'A' ? copy.a : name === 'B' ? copy.b : copy.c;
  }

  function value(name: Measure, found: number | null): string {
    if (found === null) return '';
    if (PERCENTS.has(name)) return accountFormat.share(found);
    if (name === 'fa_at_a_recall') return accountFormat.number(Math.round(found));
    return accountFormat.score(found);
  }

  /** Whether a chance's value of a measure is better than every other's. */
  function best(scored: Scored, name: Measure, model: Model): boolean {
    const mine = scored.values[model]?.[name] ?? null;
    return scored.models.every(
      (other) => other === model || better(name, mine, scored.values[other]?.[name] ?? null),
    );
  }

  function briers(scored: Scored): string {
    return scored.models
      .map((name) => `${nameOf(name)} ${accountFormat.score(scored.values[name]?.brier ?? 0)}`)
      .join(' · ');
  }

  function leader(scored: Scored): string {
    if (scored.leader === 'none') return copy.noClosings;
    if (scored.leader === 'even') return copy.even;
    return nameOf(scored.leader);
  }

  function periodName(key: string): string {
    if (bucket === 'month') return accountFormat.monthName(key);
    if (bucket === 'week') return accountFormat.weekName(key, addDays(key, 6));
    return accountFormat.scoredDay(key);
  }

  function count(n: number): string {
    return accountFormat.number(Math.round(n));
  }

  /** Show another comparison; a sort by a chance it does not hold goes back to newest first. */
  function show(next: Comparison): void {
    const held = Object.entries(BRIER_KEY).find(([, key]) => key === sortKey)?.[0];
    if (held !== undefined && !MODELS[next].some((name) => name === held)) {
      sortKey = 'period';
      descending = true;
    }
    shown = next;
  }

  function sortBy(key: SortKey): void {
    if (sortKey === key) descending = !descending;
    else {
      sortKey = key;
      descending = true;
    }
  }

  function ariaSort(key: SortKey): 'ascending' | 'descending' | 'none' {
    if (sortKey !== key) return 'none';
    return descending ? 'descending' : 'ascending';
  }
</script>

<section class="winning" data-testid="winning">
  <h4 class="title">{copy.title}</h4>
  <p class="naming" data-testid="winning-legend">{copy.legend}</p>
  <p class="muted intro">{copy.intro}</p>
  <p class="muted intro" data-testid="winning-fair">{copy.fair}</p>

  <div class="controls">
    <div class="segments wrap" role="group" aria-label={copy.period}>
      {#each PRESETS as name (name)}
        <button
          type="button"
          class="button"
          class:primary={preset === name}
          aria-pressed={preset === name}
          onclick={() => {
            pick(name);
          }}>{copy.presets[name]}</button
        >
      {/each}
    </div>
    {#if preset === 'custom'}
      <div class="dates">
        <label>{copy.from} <input type="date" bind:value={from} data-testid="winning-from" /></label
        >
        <label>{copy.to} <input type="date" bind:value={to} data-testid="winning-to" /></label>
      </div>
    {/if}
    <div class="segments" role="group" aria-label={copy.issue}>
      {#each ISSUES as name (name)}
        <button
          type="button"
          class="button"
          class:primary={issue === name}
          aria-pressed={issue === name}
          onclick={() => {
            issue = name;
          }}>{copy.issues[name]}</button
        >
      {/each}
    </div>
    <label
      >{copy.unit}
      <select bind:value={unit} data-testid="winning-unit">
        {#each UNITS as name (name)}
          <option value={name}>{copy.units[name]}</option>
        {/each}
      </select>
    </label>
    <span class="muted stamp">{copy.scored} {accountFormat.when(board.updatedAt)}</span>
  </div>

  {#if empty}
    <p class="muted" data-testid="winning-empty">{copy.empty}</p>
  {:else}
    <div class="heads" data-testid="winning-headline">
      {#each heads as head (head.comparison)}
        {@const scored = head.scored}
        <div class="tile head" data-testid={`winning-${head.comparison}`}>
          <span class="names">{names(head.comparison)}</span>
          <span class="label">{copy.comparisons[head.comparison]}</span>
          {#if scored === null}
            <span class="value small">{copy.none}</span>
          {:else if scored.leader === 'none'}
            <span class="value">{copy.noClosings}</span>
            <span class="label">{copy.noClosingsWhy}</span>
          {:else if scored.leader === 'even'}
            <span class="value">{copy.even}</span>
            <span class="label">{copy.evenWhy}</span>
          {:else}
            {@const name = scored.leader}
            <span class="value" data-testid="winning-verdict"
              >{tooClose(head.range) ? copy.close : accountFormat.ahead(nameOf(name))}</span
            >
            <span class="label">{accountFormat.lower(nameOf(name))}</span>
            <span class="label">{accountFormat.winsOf8(leaderWins(scored) ?? 0)}</span>
            <span class="label">{copy.gap}: {accountFormat.score(scored.gap ?? 0)}</span>
            <span class="label" data-testid="winning-range"
              >{#if head.range === null}{copy.noRange}{:else}{copy.range}: {accountFormat.scoreRange(
                  head.range[0],
                  head.range[1],
                )} · {head.range[0] > 0 ? copy.rangeAbove : copy.rangeHolds}{/if}</span
            >
          {/if}
          {#if scored !== null}
            <span class="label">{copy.brier}: {briers(scored)}</span>
          {/if}
        </div>
      {/each}
    </div>

    <div class="controls">
      <div class="segments wrap" role="group" aria-label={copy.shown}>
        {#each COMPARISONS as name (name)}
          <button
            type="button"
            class="button"
            class:primary={shown === name}
            aria-pressed={shown === name}
            onclick={() => {
              show(name);
            }}>{names(name)}</button
          >
        {/each}
      </div>
    </div>

    {#if picked === null}
      <p class="muted">{copy.none}</p>
    {:else}
      {@const scored = picked}
      <h4>{copy.measures}</h4>
      <p class="muted intro">{copy.comparisons[shown]}</p>
      <div class="scroll">
        <table data-testid="winning-measures">
          <thead>
            <tr>
              <th>{copy.measure}</th>
              {#each models as name (name)}<th>{nameOf(name)}</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each MEASURES as measure (measure)}
              <tr>
                <th scope="row">{measureNames[measure]}</th>
                {#each models as name (name)}
                  <td class:best={best(scored, measure, name)}
                    >{value(measure, scored.values[name]?.[measure] ?? null)}</td
                  >
                {/each}
              </tr>
            {/each}
            <tr>
              <th scope="row">{copy.wins}</th>
              {#each models as name (name)}<td>{accountFormat.number(scored.wins[name])}</td>{/each}
            </tr>
            {#each CALL_NAMES as call (call)}
              <tr>
                <th scope="row">{copy[call]}</th>
                {#each models as name (name)}<td>{count(scored.calls[name]?.[call] ?? 0)}</td
                  >{/each}
              </tr>
            {/each}
            <tr>
              <th scope="row">{copy.rows}</th>
              {#each models as name (name)}<td>{accountFormat.number(scored.rows)}</td>{/each}
            </tr>
            <tr>
              <th scope="row">{copy.units[unit]}</th>
              {#each models as name (name)}<td>{count(scored.weight)}</td>{/each}
            </tr>
            <tr>
              <th scope="row">{copy.closed}</th>
              {#each models as name (name)}<td>{count(scored.closed)}</td>{/each}
            </tr>
            <tr>
              <th scope="row">{copy.days}</th>
              {#each models as name (name)}<td>{accountFormat.number(scored.days)}</td>{/each}
            </tr>
          </tbody>
        </table>
      </div>

      <h4>{copy.breakdown}</h4>
      <div class="segments" role="group" aria-label={copy.breakdown}>
        {#each BUCKETS as name (name)}
          <button
            type="button"
            class="button"
            class:primary={bucket === name}
            aria-pressed={bucket === name}
            onclick={() => {
              bucket = name;
            }}>{copy.buckets[name]}</button
          >
        {/each}
      </div>
      <div class="scroll">
        <table class="breakdown" data-testid="winning-breakdown">
          <thead>
            <tr>
              <th rowspan="2" aria-sort={ariaSort('period')}>
                <button
                  type="button"
                  class="sort"
                  onclick={() => {
                    sortBy('period');
                  }}>{copy.bucketNames[bucket]}</button
                >
              </th>
              <th colspan={models.length} class="group">{copy.brier}</th>
              <th rowspan="2" aria-sort={ariaSort('leader')}>
                <button
                  type="button"
                  class="sort"
                  onclick={() => {
                    sortBy('leader');
                  }}>{copy.ahead}</button
                >
              </th>
              <th rowspan="2" aria-sort={ariaSort('wins')}>
                <button
                  type="button"
                  class="sort"
                  onclick={() => {
                    sortBy('wins');
                  }}>{copy.winsOf}</button
                >
              </th>
              <th rowspan="2" aria-sort={ariaSort('rows')}>
                <button
                  type="button"
                  class="sort"
                  onclick={() => {
                    sortBy('rows');
                  }}>{copy.rows}</button
                >
              </th>
              <th rowspan="2" aria-sort={ariaSort('closed')}>
                <button
                  type="button"
                  class="sort"
                  onclick={() => {
                    sortBy('closed');
                  }}>{copy.closed}</button
                >
              </th>
            </tr>
            <tr>
              {#each models as name (name)}
                <th aria-sort={ariaSort(BRIER_KEY[name])}>
                  <button
                    type="button"
                    class="sort"
                    onclick={() => {
                      sortBy(BRIER_KEY[name]);
                    }}>{nameOf(name)}</button
                  >
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each sorted as row (row.key)}
              {@const s = row.scored}
              {@const wins = leaderWins(s)}
              <tr>
                <th scope="row">{periodName(row.key)}</th>
                {#each models as name (name)}
                  <td class:best={s.leader === name}
                    >{accountFormat.score(s.values[name]?.brier ?? 0)}</td
                  >
                {/each}
                <td>{leader(s)}</td>
                <td>{wins === null ? '' : accountFormat.number(wins)}</td>
                <td>{accountFormat.number(s.rows)}</td>
                <td>{count(s.closed)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}
</section>

<style>
  .title {
    margin: 0 0 6px;
    font-size: 16px;
    font-weight: 600;
  }

  /* Not "legend": the map's own fixed legend (index.html) takes that class everywhere. */
  .naming {
    margin: 0 0 6px;
    font-size: 13px;
    font-weight: 600;
  }

  .intro {
    margin: 0 0 12px;
    font-size: 13px;
    line-height: 19px;
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 16px;
    align-items: center;
    margin-bottom: 12px;
    font-size: 13px;
  }

  .segments {
    display: flex;
    gap: 6px;
  }

  .segments.wrap {
    flex-wrap: wrap;
  }

  .controls label,
  .dates {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
  }

  .stamp {
    font-size: 12px;
  }

  /* One card a comparison, across the width (the admin view's tiles are narrower). */
  .heads {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 8px;
    margin-bottom: 16px;
  }

  .head .names {
    display: block;
    font-size: 13px;
    font-weight: 600;
  }

  .head .value {
    margin-top: 6px;
  }

  .value.small {
    font-size: 15px;
  }

  td.best {
    font-weight: 600;
  }

  .group {
    text-align: left;
  }

  /* On a phone the breakdown scrolls sideways rather than break a day's name over lines. */
  .breakdown th,
  .breakdown td {
    white-space: nowrap;
  }

  /* Its heads may break, so each chance's name stands whole before the table is scrolled. */
  .breakdown thead th {
    white-space: normal;
  }

  .sort {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    padding: 0;
    font: inherit;
    font-weight: 500;
    color: inherit;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .sort::after {
    width: 0;
    height: 0;
    content: '';
    border-right: 4px solid transparent;
    border-left: 4px solid transparent;
    opacity: 0;
  }

  [aria-sort='descending'] .sort::after {
    border-top: 5px solid currentcolor;
    opacity: 1;
  }

  [aria-sort='ascending'] .sort::after {
    border-bottom: 5px solid currentcolor;
    opacity: 1;
  }

  .sort:focus-visible {
    outline: 1px solid var(--text-2);
    outline-offset: 2px;
  }

  h4 {
    margin: 20px 0 8px;
    font-size: 14px;
    font-weight: 600;
  }
</style>
