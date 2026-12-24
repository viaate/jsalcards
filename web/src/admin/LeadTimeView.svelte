<script lang="ts">
  import { accountFormat, adminCopy } from '../copy-account';
  import { PRESETS, presetPeriod, type Period, type Preset } from './leaderboard';
  import {
    COMPARISONS,
    LEADS,
    MODELS,
    THRESHOLDS,
    coverageOf,
    summaryOf,
    type Comparison,
    type Lead,
    type LeadNumbers,
    type LeadSummary,
    type LeadTime,
    type Model,
  } from './leadtime';

  interface Props {
    file: LeadTime;
    /** The viewer's date today (YYYY-MM-DD), which the presets count back from. */
    today: string;
  }

  let { file, today }: Props = $props();

  const copy = adminCopy.early;
  const days = adminCopy.winning;

  let preset = $state<Preset>('all');
  let from = $state('');
  let to = $state('');
  let shown = $state<Comparison>('ab');

  const period = $derived<Period>(
    preset === 'custom'
      ? { from: from === '' ? null : from, to: to === '' ? null : to }
      : presetPeriod(preset, today),
  );
  const coverage = $derived(coverageOf(file, period));
  const summary = $derived(summaryOf(file, shown, period));
  const models = $derived(MODELS[shown]);

  function pick(next: Preset): void {
    if (next === 'custom' && preset !== 'custom') {
      const current = preset === 'all' ? { from: file.first, to: file.last } : period;
      from = current.from ?? '';
      to = current.to ?? '';
    }
    preset = next;
  }

  function nameOf(name: Model): string {
    return name === 'A' ? days.a : name === 'B' ? days.b : days.c;
  }

  function lead(at: Lead): LeadSummary | undefined {
    return summary.leads[String(at)];
  }

  function numbers(at: Lead, name: Model): LeadNumbers | undefined {
    return lead(at)?.models[name];
  }

  function share(found: number | null | undefined): string {
    return found === null || found === undefined ? '' : accountFormat.share(found);
  }

  function score(found: number | null | undefined): string {
    return found === null || found === undefined ? '' : accountFormat.score(found);
  }

  function hoursOf(found: number | null | undefined): string {
    return found === null || found === undefined ? '' : accountFormat.hours(found);
  }

  function count(n: number | undefined): string {
    return accountFormat.number(n ?? 0);
  }

  function spanOf(found: { days: number; from: string | null; to: string | null }): string {
    return found.from === null || found.to === null
      ? ''
      : accountFormat.daysFrom(found.days, found.from, found.to);
  }
</script>

<section class="early" data-testid="early">
  <h4 class="title">{copy.title}</h4>
  <p class="naming" data-testid="early-legend">{copy.legend}</p>
  <p class="muted intro">{copy.intro}</p>
  <p class="muted intro" data-testid="early-when">{copy.whenA}</p>
  <p class="muted intro">{copy.whenBC}</p>
  <p class="muted intro" data-testid="early-board">{copy.board}</p>

  <div class="controls">
    <div class="segments wrap" role="group" aria-label={days.period}>
      {#each PRESETS as name (name)}
        <button
          type="button"
          class="button"
          class:primary={preset === name}
          aria-pressed={preset === name}
          onclick={() => {
            pick(name);
          }}>{days.presets[name]}</button
        >
      {/each}
    </div>
    {#if preset === 'custom'}
      <div class="dates">
        <label>{days.from} <input type="date" bind:value={from} data-testid="early-from" /></label>
        <label>{days.to} <input type="date" bind:value={to} data-testid="early-to" /></label>
      </div>
    {/if}
    <span class="muted stamp">{copy.counted} {accountFormat.when(file.updatedAt)}</span>
  </div>

  {#if coverage.days === 0 || coverage.from === null || coverage.to === null}
    <p class="muted" data-testid="early-empty">{copy.empty}</p>
  {:else}
    <p class="covered" data-testid="early-covered">
      {accountFormat.daysFrom(coverage.days, coverage.from, coverage.to)} · {accountFormat.districtDays(
        coverage.closed,
        coverage.open,
      )}{#if coverage.noZone > 0}
        · {accountFormat.noZone(coverage.noZone)}{/if}
    </p>

    <div class="controls">
      <div class="segments wrap" role="group" aria-label={copy.rows}>
        {#each COMPARISONS as name (name)}
          <button
            type="button"
            class="button"
            class:primary={shown === name}
            aria-pressed={shown === name}
            onclick={() => {
              shown = name;
            }}>{copy.comparisons[name]}</button
          >
        {/each}
      </div>
    </div>
    <p class="muted intro">{copy.comparisonsWhy[shown]}</p>

    <h4>{copy.closingsTitle}</h4>
    <p class="muted intro" data-testid="early-passes">{copy.passes}</p>
    <div class="scroll">
      <table data-testid="early-closings">
        <thead>
          <tr>
            <th>{copy.ahead}</th>
            <th>{copy.chance}</th>
            <th>{copy.median}</th>
            {#each THRESHOLDS as t (t)}<th>{copy.atLeast[t]}</th>{/each}
            <th>{copy.closings}</th>
          </tr>
        </thead>
        <tbody>
          {#each LEADS as at (at)}
            {@const held = lead(at)}
            {#if held === undefined || held.rows === 0}
              <tr data-testid={`early-closings-${String(at)}`}>
                <th scope="row">{copy.leads[at]}</th>
                <td class="muted" colspan={3 + THRESHOLDS.length}>{copy.noNumber}</td>
              </tr>
            {:else}
              {#each models as name, i (name)}
                {@const n = numbers(at, name)}
                <tr data-testid={`early-closings-${String(at)}`}>
                  {#if i === 0}
                    <th scope="row" rowspan={models.length}
                      >{copy.leads[at]}<span class="muted small">{spanOf(held)}</span></th
                    >
                  {/if}
                  <td>{nameOf(name)}</td>
                  <td>{share(n?.median)}</td>
                  {#each THRESHOLDS as t (t)}<td>{share(n?.closed_at[String(t)])}</td>{/each}
                  <td>{count(n?.closed)}</td>
                </tr>
              {/each}
            {/if}
          {/each}
        </tbody>
      </table>
    </div>

    <h4>{copy.openTitle}</h4>
    <div class="scroll">
      <table data-testid="early-open">
        <thead>
          <tr>
            <th>{copy.ahead}</th>
            <th>{copy.chance}</th>
            {#each THRESHOLDS as t (t)}<th>{copy.atLeast[t]}</th>{/each}
            <th>{copy.openDays}</th>
          </tr>
        </thead>
        <tbody>
          {#each LEADS as at (at)}
            {@const held = lead(at)}
            {#if held === undefined || held.rows === 0}
              <tr>
                <th scope="row">{copy.leads[at]}</th>
                <td class="muted" colspan={2 + THRESHOLDS.length}>{copy.noNumber}</td>
              </tr>
            {:else}
              {#each models as name, i (name)}
                {@const n = numbers(at, name)}
                <tr>
                  {#if i === 0}
                    <th scope="row" rowspan={models.length}
                      >{copy.leads[at]}<span class="muted small">{spanOf(held)}</span></th
                    >
                  {/if}
                  <td>{nameOf(name)}</td>
                  {#each THRESHOLDS as t (t)}<td>{share(n?.open_at[String(t)])}</td>{/each}
                  <td>{count(n?.open)}</td>
                </tr>
              {/each}
            {/if}
          {/each}
        </tbody>
      </table>
    </div>

    <h4>{copy.brierTitle}</h4>
    <div class="scroll">
      <table data-testid="early-brier">
        <thead>
          <tr>
            <th>{copy.ahead}</th>
            {#each models as name (name)}<th>{nameOf(name)}</th>{/each}
            <th>{copy.closings}</th>
            <th>{copy.openDays}</th>
            <th>{copy.days}</th>
          </tr>
        </thead>
        <tbody>
          {#each LEADS as at (at)}
            {@const held = lead(at)}
            <tr>
              <th scope="row">{copy.leads[at]}</th>
              {#if held === undefined || held.rows === 0}
                <td class="muted" colspan={models.length + 3}>{copy.noNumber}</td>
              {:else}
                {#each models as name (name)}<td>{score(numbers(at, name)?.brier)}</td>{/each}
                <td>{count(numbers(at, 'A')?.closed)}</td>
                <td>{count(numbers(at, 'A')?.open)}</td>
                <td class="nowrap">{spanOf(held)}</td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <h4>{copy.firstTitle}</h4>
    {#if summary.first.rows === 0}
      <p class="muted">{copy.noNumber}</p>
    {:else}
      <p class="muted intro" data-testid="early-first-covered">
        {spanOf(summary.first)} · {accountFormat.closingsCount(summary.first.rows)}
      </p>
      <div class="scroll">
        <table data-testid="early-first">
          <thead>
            <tr>
              <th>{copy.threshold}</th>
              <th>{copy.chance}</th>
              <th>{copy.medianHours}</th>
              <th>{copy.never}</th>
              <th>{copy.closings}</th>
            </tr>
          </thead>
          <tbody>
            {#each THRESHOLDS as t (t)}
              {#each models as name, i (name)}
                {@const r = summary.first.models[name]?.[String(t)]}
                <tr>
                  {#if i === 0}
                    <th scope="row" rowspan={models.length}>{copy.atLeast[t]}</th>
                  {/if}
                  <td>{nameOf(name)}</td>
                  <td>{hoursOf(r?.median_hours)}</td>
                  <td>{count(r?.never)}</td>
                  <td>{count(summary.first.rows)}</td>
                </tr>
              {/each}
            {/each}
          </tbody>
        </table>
      </div>
      <p class="muted intro">{copy.firstWhy}</p>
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

  .covered {
    margin: 0 0 12px;
    font-size: 14px;
    font-weight: 600;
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

  th .small {
    display: block;
    font-size: 11px;
    font-weight: 400;
  }

  /* On a phone the tables scroll sideways rather than break a lead's name over lines. */
  th,
  td,
  .nowrap {
    white-space: nowrap;
  }

  /* Its heads may break, so each chance's name stands whole before a table is scrolled. */
  thead th {
    white-space: normal;
  }

  h4 {
    margin: 20px 0 8px;
    font-size: 14px;
    font-weight: 600;
  }
</style>
