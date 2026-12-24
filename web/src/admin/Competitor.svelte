<script lang="ts">
  import type { Services } from '../app/boot';
  import { accountFormat, adminCopy } from '../copy-account';
  import {
    BANDS,
    BOARDS,
    SPLITS,
    UNITS,
    dayAhead,
    openingBoard,
    parseScoreboard,
    relativeGap,
    scoreboardUrl,
    verdictOf,
    type Board,
    type BoardName,
    type Scoreboard,
    type SplitName,
    type UnitName,
    type Winner,
  } from './competitor';
  import { adminLiveFetch } from './live-read';
  import TrialSection from './CompetitorTrial.svelte';
  import FairBoard from './FairBoard.svelte';
  import ZipDays from './CompetitorZipDays.svelte';

  interface Props {
    app: Services | null;
  }

  let { app }: Props = $props();

  let board = $state<Scoreboard | null | undefined>(undefined);
  let set = $state<BoardName>('live_winter');
  /** Whether the admin picked a board: a refresh keeps it while it has rows. */
  let picked = false;
  let unit = $state<UnitName>('school_day');
  let split = $state<SplitName>('alert');

  const copy = adminCopy.competitor;
  const shown = $derived<Board | null>(board === undefined || board === null ? null : board[set]);
  const scores = $derived(shown?.units[unit] ?? null);
  const verdict = $derived(scores === null ? null : verdictOf(scores));
  const foldsShown = $derived(shown !== null && Object.keys(shown.folds).length > 0);

  async function load(services: Services): Promise<void> {
    board = undefined;
    const url = scoreboardUrl(services.data.files);
    if (url === null) {
      board = null;
      return;
    }
    try {
      const response = await adminLiveFetch(url, { cache: 'no-cache' });
      board = response.ok ? parseScoreboard(await response.json()) : null;
    } catch {
      board = null;
    }
    if (board !== null && (!picked || board[set] === null)) set = openingBoard(board);
  }

  let started = false;
  $effect(() => {
    if (app !== null && !started) {
      started = true;
      void load(app);
    }
  });

  function ahead(winner: Winner): string {
    if (winner === 'none') return copy.noClosings;
    return winner === 'ours' ? copy.ours : winner === 'theirs' ? copy.theirs : copy.even;
  }

  function group(name: string): string {
    return (copy.groups as Readonly<Record<string, string>>)[name] ?? name;
  }

  function pct(value: number | null): string {
    return value === null ? '' : accountFormat.share(value);
  }

  function issueName(issue: string): string {
    return issue === 'evening' ? copy.groups.evening : copy.groups.morning;
  }
</script>

<section class="competitor">
  <p class="muted intro">{copy.intro}</p>
  {#if board === undefined}
    <p class="muted">{copy.loading}</p>
  {:else if board === null}
    <p class="muted">{copy.unread}</p>
  {:else}
    {#if board.fair !== null}
      <FairBoard fair={board.fair} />
    {/if}
    <div class="controls">
      <div class="segments wrap" role="group" aria-label={copy.set}>
        {#each BOARDS as name (name)}
          <button
            type="button"
            class="button"
            class:primary={set === name}
            aria-pressed={set === name}
            onclick={() => {
              set = name;
              picked = true;
            }}>{copy[name]}</button
          >
        {/each}
      </div>
      <label
        >{copy.unit}
        <select bind:value={unit}>
          {#each UNITS as name (name)}
            <option value={name}>{copy.units[name]}</option>
          {/each}
        </select>
      </label>
      <span class="muted stamp">{copy.scored} {accountFormat.when(board.generatedAt)}</span>
    </div>

    <p class="muted intro" data-testid="competitor-counts">{copy.counts[set]}</p>
    {#if set === 'backtest'}
      <p class="muted intro" data-testid="competitor-archive-rule">{copy.archiveRule}</p>
    {/if}
    {#if shown === null || scores === null}
      <p class="muted">{copy.none}</p>
    {:else}
      <div class="tiles" data-testid="competitor-headline">
        <div class="tile">
          {#if verdict === 'unclear'}
            <span class="value">{copy.unclear}</span><span class="label"
              >{scores.winner === 'ours' ? copy.unclearOurs : copy.unclearTheirs}</span
            >
          {:else}
            <span class="value">{ahead(scores.winner)}</span><span class="label">{copy.ahead}</span>
          {/if}
        </div>
        <div class="tile">
          <span class="value">{accountFormat.score(scores.ours.brier)}</span><span class="label"
            >{copy.ours}, {copy.brier}</span
          >
        </div>
        <div class="tile">
          <span class="value">{accountFormat.score(scores.theirs.brier)}</span><span class="label"
            >{copy.theirs}, {copy.brier}</span
          >
        </div>
        <div class="tile">
          <span class="value">{accountFormat.relative(relativeGap(scores))}</span><span
            class="label">{copy.relative}</span
          >
        </div>
        <div class="tile">
          <span class="value">{accountFormat.signedScore(scores.margin)}</span><span class="label"
            >{copy.gap}</span
          >
        </div>
        {#if scores.interval !== null}
          <div class="tile">
            <span class="value small"
              >{accountFormat.scoreRange(scores.interval[0], scores.interval[1])}</span
            ><span class="label">{copy.range}</span>
          </div>
        {/if}
        <div class="tile">
          <span class="value">{accountFormat.number(scores.days)}</span><span class="label"
            >{copy.days}</span
          >
        </div>
        <div class="tile">
          <span class="value">{accountFormat.number(Math.round(scores.weight))}</span><span
            class="label">{copy.units[unit]}</span
          >
        </div>
        <div class="tile">
          <span class="value">{pct(scores.closedShare)}</span><span class="label"
            >{copy.closedShare}</span
          >
        </div>
      </div>

      <h4>{copy.scores}</h4>
      <div class="scroll">
        <table data-testid="competitor-scores">
          <thead>
            <tr><th></th><th>{copy.ours}</th><th>{copy.theirs}</th></tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{copy.brier}</th>
              <td>{accountFormat.score(scores.ours.brier)}</td>
              <td>{accountFormat.score(scores.theirs.brier)}</td>
            </tr>
            <tr>
              <th scope="row">{copy.logLoss}</th>
              <td>{accountFormat.score(scores.ours.logLoss)}</td>
              <td>{accountFormat.score(scores.theirs.logLoss)}</td>
            </tr>
            <tr>
              <th scope="row">{copy.auc}</th>
              <td>{scores.ours.auc === null ? '' : accountFormat.score(scores.ours.auc)}</td>
              <td>{scores.theirs.auc === null ? '' : accountFormat.score(scores.theirs.auc)}</td>
            </tr>
            <tr>
              <th scope="row">{copy.caught}</th>
              <td>{pct(scores.ours.caught)}</td>
              <td>{pct(scores.theirs.caught)}</td>
            </tr>
            <tr>
              <th scope="row">{copy.precision}</th>
              <td>{pct(scores.ours.precision)}</td>
              <td>{pct(scores.theirs.precision)}</td>
            </tr>
            <tr>
              <th scope="row">{copy.falseAlarms}</th>
              <td>{accountFormat.number(Math.round(scores.ours.falseAlarms))}</td>
              <td>{accountFormat.number(Math.round(scores.theirs.falseAlarms))}</td>
            </tr>
            <tr>
              <th scope="row">{copy.mean}</th>
              <td>{pct(scores.ours.mean)}</td>
              <td>{pct(scores.theirs.mean)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="muted intro rows-rule" data-testid="competitor-rows-rule">{copy.rowsRule}</p>

      <h4>{copy.split}</h4>
      <label class="split"
        >{copy.split}
        <select bind:value={split} data-testid="competitor-split">
          {#each SPLITS as name (name)}
            <option value={name}>{copy.splits[name]}</option>
          {/each}
        </select>
      </label>
      {#if split === 'season' && foldsShown}
        <p class="muted intro" data-testid="competitor-folds">{copy.folds}</p>
      {/if}
      <div class="scroll">
        <table data-testid="competitor-breakdown">
          <thead>
            <tr>
              <th>{copy.group}</th>
              {#if split === 'season' && foldsShown}
                <th>{copy.trained}</th>
              {/if}
              <th>{copy.weight}</th>
              <th>{copy.closedShare}</th>
              <th>{copy.ours}</th>
              <th>{copy.theirs}</th>
              <th>{copy.ahead}</th>
            </tr>
          </thead>
          <tbody>
            {#each shown.splits[split] ?? [] as [name, row] (name)}
              {@const fold = split === 'season' ? shown.folds[name] : undefined}
              <tr>
                <th scope="row"
                  >{group(name)}{#if fold?.thin === true}<span class="thin">, {copy.thin}</span
                    >{/if}</th
                >
                {#if split === 'season' && foldsShown}
                  <td>{fold === undefined ? '' : accountFormat.number(fold.trainingRows)}</td>
                {/if}
                <td>{accountFormat.number(Math.round(row.weight))}</td>
                <td>{pct(row.closedShare)}</td>
                <td>{accountFormat.score(row.ours.brier)}</td>
                <td>{accountFormat.score(row.theirs.brier)}</td>
                <td>{ahead(row.winner)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <h4 data-testid="competitor-calibration-title">{copy.calibration[unit]}</h4>
      <div class="scroll">
        <table data-testid="competitor-calibration">
          <thead>
            <tr>
              <th>{copy.chance}</th>
              <th>{copy.ours}, {copy.weight}</th>
              <th>{copy.ours}, {copy.mean}</th>
              <th>{copy.ours}, {copy.closed}</th>
              <th>{copy.theirs}, {copy.weight}</th>
              <th>{copy.theirs}, {copy.mean}</th>
              <th>{copy.theirs}, {copy.closed}</th>
            </tr>
          </thead>
          <tbody>
            {#each [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9] as low (low)}
              {@const ours = scores.ours.reliability.find((bin) => bin.low === low)}
              {@const theirs = scores.theirs.reliability.find((bin) => bin.low === low)}
              <tr>
                <th scope="row">{accountFormat.percent(low)}</th>
                <td>{ours === undefined ? '' : accountFormat.number(Math.round(ours.weight))}</td>
                <td>{ours === undefined ? '' : pct(ours.chance)}</td>
                <td>{ours === undefined ? '' : pct(ours.closed)}</td>
                <td
                  >{theirs === undefined ? '' : accountFormat.number(Math.round(theirs.weight))}</td
                >
                <td>{theirs === undefined ? '' : pct(theirs.chance)}</td>
                <td>{theirs === undefined ? '' : pct(theirs.closed)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <h4>{copy.bands}</h4>
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>{copy.band}</th>
              <th>{copy.weight}</th>
              <th>{copy.noSchool}</th>
              <th>{copy.delayed}</th>
            </tr>
          </thead>
          <tbody>
            {#each BANDS as name (name)}
              {@const band = shown.bands.find((item) => item.band === name)}
              <tr>
                <th scope="row">{copy.bandNames[name]}</th>
                <td>{band === undefined ? '' : accountFormat.number(Math.round(band.weight))}</td>
                <td>{pct(band?.noSchool ?? null)}</td>
                <td>{pct(band?.delayed ?? null)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <h4>{copy.zipsAhead}</h4>
      <div class="tiles">
        <div class="tile">
          <span class="value">{accountFormat.number(shown.zips.ours)}</span><span class="label"
            >{copy.ours}</span
          >
        </div>
        <div class="tile">
          <span class="value">{accountFormat.number(shown.zips.theirs)}</span><span class="label"
            >{copy.theirs}</span
          >
        </div>
        <div class="tile">
          <span class="value">{accountFormat.number(shown.zips.tie)}</span><span class="label"
            >{copy.even}</span
          >
        </div>
      </div>
      {#if shown.theirsMost.length > 0}
        <h4>{copy.theirsMost}</h4>
        <div class="scroll">
          <table data-testid="competitor-zips">
            <thead>
              <tr>
                <th>{copy.zip}</th>
                <th>{copy.state}</th>
                <th>{copy.rows}</th>
                <th>{copy.ours}</th>
                <th>{copy.theirs}</th>
              </tr>
            </thead>
            <tbody>
              {#each shown.theirsMost as row (row.zip)}
                <tr>
                  <td>{row.zip}</td>
                  <td>{row.state ?? ''}</td>
                  <td>{accountFormat.number(row.rows)}</td>
                  <td>{accountFormat.score(row.ours)}</td>
                  <td>{accountFormat.score(row.theirs)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
      <ZipDays title={copy.gains} rows={shown.gains} />

      {#if shown.days.length > 0}
        <h4>{copy.daily}</h4>
        <div class="scroll">
          <table data-testid="competitor-days">
            <thead>
              <tr>
                <th>{copy.day}</th>
                <th>{copy.issue}</th>
                <th>{copy.weight}</th>
                <th>{copy.closed}</th>
                <th>{copy.ours}</th>
                <th>{copy.theirs}</th>
                <th>{copy.ours}, {copy.mean}</th>
                <th>{copy.theirs}, {copy.mean}</th>
              </tr>
            </thead>
            <tbody>
              {#each [...shown.days].reverse() as row (`${row.day}|${row.issue}`)}
                <tr>
                  <td>{accountFormat.scoredDay(row.day)}</td>
                  <td>{issueName(row.issue)}</td>
                  <td>{accountFormat.number(Math.round(row.weight))}</td>
                  <td>{accountFormat.number(Math.round(row.closed))}</td>
                  <td class:best={dayAhead(row) === 'ours'}>{accountFormat.score(row.ours)}</td>
                  <td class:best={dayAhead(row) === 'theirs'}>{accountFormat.score(row.theirs)}</td>
                  <td>{pct(row.oursMean)}</td>
                  <td>{pct(row.theirsMean)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
      <ZipDays title={copy.worstOurs} rows={shown.worstOurs} />
      <ZipDays title={copy.worstTheirs} rows={shown.worstTheirs} />
    {/if}
    {#if board.trial !== null}
      <TrialSection trial={board.trial} />
    {/if}
    <button
      class="button refresh"
      type="button"
      onclick={() => {
        if (app !== null) void load(app);
      }}>{copy.refresh}</button
    >
  {/if}
</section>

<style>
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
  .split {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
  }

  .split {
    margin-bottom: 8px;
  }

  .stamp {
    font-size: 12px;
  }

  .value.small {
    font-size: 15px;
  }

  td.best {
    font-weight: 600;
  }

  .thin {
    font-weight: 400;
    color: var(--text-2);
  }

  .refresh {
    margin-top: 16px;
  }

  .rows-rule {
    margin-top: 8px;
  }

  h4 {
    margin: 20px 0 8px;
    font-size: 14px;
    font-weight: 600;
  }
</style>
