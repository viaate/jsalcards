<script lang="ts">
  import type { Snippet } from 'svelte';

  import type { DistrictSchoolView, DistrictView } from '../app/district';
  import { nameTab, panelPageShown, servedPage } from '../app/page-link';
  import { copy } from '../copy';
  import { pagesFormat } from '../copy-pages';
  import ChanceSection from './ChanceSection.svelte';
  /*
    The school panel's module comes with this one: what the two share (the chance section, the
    pages' words) then stays in the school panel's chunk, which a school picked from the list
    needs anyway, and the page's first script, which lists the chunks that panel needs, names
    no chunk more for them (e2e/shell.spec.ts, its gzip budget).
  */
  import './DetailPanel.svelte';
  import type HabitCardType from './HabitCard.svelte';
  import { habitPlace } from './habit-place.svelte';
  import PanelShell from './PanelShell.svelte';

  interface Props {
    view: DistrictView;
    onclose: () => void;
    /** Opens a school from the list, as a pick of it on the map would. */
    onschool: (school: DistrictSchoolView) => void;
    /** On a phone, the sheet came to rest at another height: the map's labels make room for it. */
    onsettle?: () => void;
    /** The district's own link, for what "Show a friend" sends; none, and it is not offered. */
    link?: (() => string | null) | undefined;
    /** The panel's element, for the page to focus after a pick. */
    element?: HTMLElement | undefined;
  }

  let {
    view,
    onclose,
    onschool,
    onsettle = () => undefined,
    link,
    element = $bindable(),
  }: Props = $props();

  /** The glyph's class for a status line's tone, as the legend draws each status. */
  const GLYPHS = {
    closed: 'is-closed',
    delayed: 'is-delayed',
    remote: 'is-remote',
    earlyDismissal: 'is-early-dismissal',
    open: 'is-open',
  } as const;

  /** "School district in Missouri · 3 schools": what it is, as its page says it, and its size. */
  const place = $derived(
    view.stateName === null
      ? view.size
      : `${pagesFormat.districtIn(view.stateName)} · ${view.size}`,
  );

  // Opened over its own page, the panel says what that page says first, even when nothing is posted,
  // with the time of the file that says so.
  const quiet = $derived(
    view.quiet === undefined || servedPage(view.page) === null
      ? null
      : `${pagesFormat.answer(view.name, [{ day: view.quiet.day, status: null }])} ${view.quiet.updated}`,
  );

  // The district's own page is the address search engines keep for this one (app/page-link.ts).
  const ownPage = $derived(view.page);
  $effect(() => (ownPage === undefined ? undefined : panelPageShown(ownPage)));

  // The tab's title and the page's description name the open district, as its own page does,
  // so search engines and shared links tell one district from another; both back on close.
  $effect(() => {
    const { name, state, stateName, count } = view;
    if (name === '' || state === null || stateName === null) return;
    return nameTab(
      view.page,
      pagesFormat.districtTitle(name, state),
      pagesFormat.districtDescription(name, stateName, count),
    );
  });

  /** The habit block's code, asked for only by a district that may have one, as a school's is. */
  let HabitCard = $state.raw<typeof HabitCardType | null>(null);
  const mayHabit = $derived(view.habit !== undefined);
  $effect(() => {
    if (!mayHabit || HabitCard !== null) return;
    import('./HabitCard.svelte')
      .then((late) => {
        HabitCard = late.default;
      })
      .catch(() => undefined);
  });
  /** Where the block stands: under the chance, or below its why where it came late. */
  const drawn = $derived(view.chance === null ? null : view.id);
  const habitAt = habitPlace(() => drawn);
</script>

{#snippet habit()}
  {#if HabitCard !== null && view.habit !== undefined}
    {#key view.id}
      <HabitCard ask={view.habit} name={view.name} {link} onshown={habitAt.shown} />
    {/key}
  {/if}
{/snippet}

<!--
  A school district's panel: where a district picked in search, or a link to
  one, lands. What it answers first is its schools' day, said once where every
  school says the same; then the district's chance of no school, as a school
  of it shows it (ChanceSection.svelte); then how easily it closes next to
  the districts nearby, where that is known and the day is one to joke about
  (HabitCard.svelte); then every school of it, today's
  statuses counted over them, each a row that opens its own panel (and says
  its own status where the schools differ). In the panels' shell, on their one
  scale and grid (PanelShell.svelte). Every line comes from the view
  (app/district.ts); nothing here is made up or filled in.
-->
<PanelShell
  label={view.name === '' ? copy.detail.district : view.name}
  busy={view.loading}
  loading={view.loading && view.name === ''}
  shows={view.id}
  page={view.page}
  {onclose}
  {onsettle}
  bind:element
>
  {#snippet head()}
    {#if view.name === ''}
      <div class="skeleton" aria-hidden="true">
        <span class="bone is-title"></span>
        <span class="bone is-line"></span>
      </div>
    {:else}
      <h2 class="name">{view.name}</h2>
      <!-- What it is and where, as its own page says it, and how many schools it has. -->
      <p class="place">{place}</p>
    {/if}
  {/snippet}

  {#if view.status.length > 0}
    <!-- The day every school of the district shares, in the school panel's words. -->
    <section class="block status" aria-label={copy.detail.status}>
      {#each view.status as line, n (n)}
        <div class="line">
          <p class="headline">
            {line.headline}<span
              class="glyph {GLYPHS[line.tone]}"
              class:is-later={line.later === true}
              aria-hidden="true"
            ></span>
          </p>
          {#if line.detail !== null}
            <p class="line-detail">{line.detail}</p>
          {/if}
          {#if line.note !== null}
            <p class="line-note">{line.note}</p>
          {/if}
          {#if line.said !== null}
            <p class="line-said">{line.said}</p>
          {/if}
        </div>
      {/each}
      {#if view.updated !== null}
        <p class="as-of">{view.updated}</p>
      {/if}
    </section>
  {/if}

  {#if quiet !== null}
    <p class="block next-chance" data-testid="nothing-posted">{quiet}</p>
  {/if}

  {#if view.chance !== null}
    <!-- The district's chance, as a school of it shows it (ChanceSection.svelte). -->
    <ChanceSection chance={view.chance} after={habitAt.low ? undefined : habit} />
  {:else if view.waitLine !== null}
    <!-- No chance only because the file holds no school day ahead yet: when the next one shows. -->
    <p class="block next-chance" data-testid="next-chance">{view.waitLine}</p>
  {/if}

  <!-- No chance to stand under, or it came late: never above what someone is reading. -->
  {#if view.chance === null || habitAt.low}{@render (habit as Snippet)()}{/if}

  <section class="block" aria-labelledby={view.loading ? undefined : 'district-schools'}>
    {#if view.loading}
      <div class="skeleton" aria-hidden="true">
        <span class="bone is-heading"></span>
        <span class="bone"></span>
        <span class="bone"></span>
        <span class="bone"></span>
      </div>
    {:else}
      {#if view.counts.length > 0}
        <div class="row tally">
          <span class="label" id="district-today">{view.tallyLabel}</span>
          <ul class="counts" aria-labelledby="district-today">
            {#each view.counts as count (count.status)}
              <li>
                <span class="glyph {GLYPHS[count.status]}" aria-hidden="true"></span>{count.text}
              </li>
            {/each}
          </ul>
        </div>
      {/if}
      {#if view.status.length === 0 && view.updated !== null}
        <!-- Each school says its own day below: when the file it comes from was made, once. -->
        <p class="as-of is-list">{view.updated}</p>
      {/if}
      <h3 class="heading" id="district-schools">{view.heading}</h3>
      {#if view.schools.length > 0}
        <ul class="list">
          {#each view.schools as school (school.id)}
            <li>
              <button
                class="school"
                type="button"
                onclick={() => {
                  onschool(school);
                }}
              >
                <span class="school-name">
                  <span class="name-text">{school.name}</span>
                  {#if school.tone !== null}
                    <span class="glyph {GLYPHS[school.tone]}" aria-hidden="true"></span>
                    <span class="sr-only">{copy.status[school.tone]}</span>
                  {/if}
                </span>
                {#if school.kind !== null}
                  <span class="kind">{school.kind}</span>
                {/if}
                {#each school.lines as text, n (n)}
                  <span class="said">{text}</span>
                {/each}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  </section>
</PanelShell>

<style>
  /*
    A district's panel, in the panels' shell (PanelShell.svelte): its type
    scale, grid and spacing are the shell's, its parts the school panel's and
    the area panel's (DetailPanel.svelte, AreaPanel.svelte).
  */
  p,
  h2,
  h3 {
    margin: 0;
  }

  /* Its name, the one heading, then its state and how many schools: as a school's name and place. */
  .name {
    font: var(--type-title);
    letter-spacing: -0.01em;
    color: var(--text-1);
    text-wrap: balance;
    overflow-wrap: break-word;
  }

  .place {
    color: var(--text-2);
  }

  /* A section: under one hairline, the same room each side of it. */
  .block {
    margin-top: var(--section);
    padding-top: var(--section);
    border-top: 1px solid var(--border-1);
  }

  /* In the chance's place, as the school panel says it: a plain sentence in the secondary gray. */
  .next-chance {
    font: var(--type-body);
    color: var(--text-2);
    text-wrap: pretty;
  }

  .heading {
    margin-bottom: var(--row);
    font: var(--type-strong);
    color: var(--text-1);
  }

  /* The day every school shares: its line first, then the details, as the school panel's. */
  .status {
    display: flex;
    flex-direction: column;
    gap: var(--row);
  }

  .headline {
    display: flex;
    gap: 8px;
    align-items: center;
    font: var(--type-title);
    letter-spacing: -0.01em;
    color: var(--text-1);
  }

  .glyph.is-open {
    box-shadow: inset 0 0 0 1.5px var(--text-2);
  }

  /* A later day's line: the map's later-day ring around a small mark of its status (DetailPanel.svelte). */
  .headline .glyph.is-later {
    position: relative;
    box-sizing: border-box;
    width: 11px;
    height: 11px;
    margin: -1.5px;
    background: none;
    border: 1px dashed var(--text-2);
    border-radius: 50%;
    box-shadow: none;
    transform: none;
  }

  .headline .glyph.is-later::after {
    position: absolute;
    inset: 2.5px;
    content: '';
    border-radius: 50%;
    opacity: 0.7;
  }

  .headline .glyph.is-later.is-closed::after {
    background: var(--status-closed);
  }

  .headline .glyph.is-later.is-delayed::after {
    box-shadow: inset 0 0 0 1px var(--status-delayed);
  }

  .headline .glyph.is-later.is-remote::after {
    inset: 3px;
    background: var(--status-remote);
    border-radius: 0.5px;
    transform: rotate(45deg);
  }

  .headline .glyph.is-later.is-early-dismissal::after {
    background: linear-gradient(90deg, var(--status-early-dismissal) 50%, transparent 50%);
    box-shadow: inset 0 0 0 1px var(--status-early-dismissal);
  }

  .line-note,
  .as-of {
    color: var(--text-2);
  }

  .as-of.is-list {
    margin: calc(var(--row) - var(--section)) 0 var(--section);
  }

  /* Today's statuses over the whole list, a row of the grid, each with the map's mark for it. */
  .row {
    display: grid;
    grid-template-columns: var(--column) minmax(0, 1fr);
    column-gap: var(--gutter);
    align-items: start;
    text-wrap: pretty;
  }

  .label {
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }

  .tally {
    margin-bottom: var(--section);
  }

  .counts {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--row);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .counts li {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  /* The schools, each a row that opens it: its name and status, what it is, its own day. */
  .list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* The rows' own gap is inside each button, so the whole of it opens the school. */
  .school {
    display: flex;
    flex-direction: column;
    width: calc(100% + 16px);
    min-width: 0;
    margin: 0 -8px;
    padding: calc(var(--row) / 2) 8px;
    font: var(--type-body);
    color: var(--text-1);
    text-align: left;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 8px;
  }

  li:first-child > .school {
    margin-top: calc(var(--row) / -2);
  }

  li:last-child > .school {
    margin-bottom: calc(var(--row) / -2);
  }

  .school:hover,
  .school:focus-visible {
    background: var(--surface-2);
    outline: none;
  }

  .school:focus-visible {
    box-shadow: inset 0 0 0 1px var(--text-3);
  }

  .school-name {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }

  .name-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .school .glyph {
    flex: none;
  }

  .school .glyph.is-remote {
    width: 7px;
    height: 7px;
  }

  .kind,
  .said {
    font: var(--type-small);
    color: var(--text-2);
  }

  .kind {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .said {
    text-wrap: pretty;
  }

  /* Until the district is read: the shape of what is coming, without words. */
  .skeleton {
    display: flex;
    flex-direction: column;
    gap: var(--row);
  }

  .bone {
    display: block;
    width: 80%;
    height: 22px;
    background: var(--surface-2);
    border-radius: 6px;
  }

  .bone.is-heading,
  .bone.is-line {
    width: 45%;
  }

  .bone.is-title {
    height: 26px;
  }
</style>
