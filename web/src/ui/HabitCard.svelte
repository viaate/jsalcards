<script lang="ts">
  import { tick } from 'svelte';
  import { habitCopy, ladder, proofParts } from '../copy-habit';
  import { shareCopy } from '../copy-share';
  import { readHabit } from '../data/habit';
  import type { Habit, HabitAsk } from '../data/habit';
  import { GAP, INK, LOOKS, STANDS, TIERS, flakeArms, hillAt, snowfall } from './habit-art';
  import type * as HabitCards from './habit-card';
  import type { HabitKind, HabitOutcome, HabitSharer } from './habit-card';
  import { COPIED_MS } from './share';

  interface Props {
    ask: HabitAsk;
    /** The school's or the district's name, for the picture and the message. */
    name: string;
    link?: (() => string | null) | undefined;
    loadCards?: () => Promise<typeof HabitCards>;
    /** Called once its row is in and it is on the panel. */
    onshown?: () => void;
  }
  let { ask, name, link, loadCards = () => import('./habit-card'), onshown }: Props = $props();

  let habit = $state.raw<Habit | null>(null);
  $effect(() => {
    let left = false;
    void readHabit(ask).then((found) => {
      if (left) return;
      habit = found;
      if (found !== null) onshown?.();
    });
    return () => {
      left = true;
    };
  });

  const phrase = $derived.by(() => {
    if (habit === null) return '';
    const { tier, part } = habit;
    if (ask.closedToday && (tier === 1 || tier === 2)) return habitCopy.closedToday[tier];
    return habitCopy.phrases[tier][ladder(part)] ?? '';
  });
  /** Its two sentences, each on a line of its own, with its counts apart so the eye finds them. */
  const lines = $derived(
    habit === null ? [] : proofParts(ask.whose, habit.none, habit.days, habit.home, habit.near),
  );

  /* The scene, in units of a card 360 wide. */
  const W = 360;
  const DROP = 13;
  const look = $derived(LOOKS[habit?.tier ?? 3]);
  const r = $derived(58 * look.size);
  const x = $derived(W * look.at);
  /** The hill's top: as low as this snowflake needs, and never so high that the night is a strip. */
  const crest = $derived(Math.max(56, r * STANDS + 10 - DROP * (2 * look.at - 1) ** 2));
  const H = $derived(crest + DROP + 16);
  const cy = $derived(hillAt(x, W, crest, DROP) - r * (STANDS - 1));
  const curve = (lift: number, foot: number): string =>
    `M0 ${String(crest + DROP - lift)}Q${String(W / 2)} ${String(crest - DROP - lift)} ${String(W)} ${String(crest + DROP - lift)}V${String(foot)}H0Z`;
  const arms = $derived(
    flakeArms(r)
      .map((arm) => `M${arm.map(([a, b]) => `${a.toFixed(2)} ${b.toFixed(2)}`).join('L')}Z`)
      .join(''),
  );
  /** Half the shared picture's snow, for the panel's strip of night, and none on the snowflake. */
  const snow = $derived(
    snowfall(Math.round(look.falling * 0.6)).filter(
      (flake) => Math.hypot(flake.x * W - x, flake.y * crest - cy) > r * 1.1,
    ),
  );

  let open = $state(false);
  let sharer: HabitSharer | null = null;
  let said = $state<{ kind: HabitKind; outcome: HabitOutcome } | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => {
    clearTimeout(timer);
  });

  async function made(): Promise<HabitSharer | null> {
    if (habit === null) return null;
    sharer ??= (await loadCards()).createHabitSharer({
      id: ask.id,
      name,
      whose: ask.whose,
      habit,
      url: () => link?.() ?? null,
    });
    return sharer;
  }

  let pills = $state<HTMLElement>();

  function show(): void {
    open = true;
    // The button is gone: a keyboard goes on from the first of the two.
    void tick().then(() => pills?.querySelector('button')?.focus());
    // Both pictures ahead of the tap: a phone's own sheet opens only within it.
    void made()
      .then((cards) => cards?.prepare())
      .catch(() => undefined);
  }

  /** One share at a time: a second tap while the phone's sheet opens would save a file as well. */
  let busy = false;

  async function share(kind: HabitKind): Promise<void> {
    if (busy) return;
    busy = true;
    let outcome: HabitOutcome = 'failed';
    try {
      outcome = (await (await made())?.share(kind)) ?? 'failed';
    } catch {
      // Said on the button.
    } finally {
      busy = false;
    }
    if (outcome === 'shared' || outcome === 'cancelled') return;
    said = { kind, outcome };
    clearTimeout(timer);
    timer = setTimeout(() => {
      said = null;
    }, COPIED_MS);
  }

  function words(kind: HabitKind): string {
    if (said?.kind !== kind || said.outcome === 'shared' || said.outcome === 'cancelled')
      return habitCopy[kind];
    return shareCopy[said.outcome];
  }
</script>

<!--
  How easily the school or the district closes next to those nearby, said the way a friend would: a big phrase, the
  counts behind it, and the snowflake standing on its place along the hill. Nothing at all, no box
  and no words, until its own row is read, and for good where there is none.
-->
{#if habit !== null}
  <section
    class="habit"
    data-testid="habit"
    data-tier={habit.tier}
    style:--night-top={look.night[0]}
    style:--night-low={look.night[1]}
    style:--glow={look.glow}
    aria-label={phrase}
  >
    <div class="sky">
      <p class="phrase" class:is-short={phrase.length <= 16}>{phrase}</p>
      <p class="proof">
        {#each lines as parts, n (n)}
          <span class="sentence"
            >{#each parts as part, at (at)}{#if at % 2 === 1}<b>{part}</b
                >{:else}{part}{/if}{/each}{n === 0 ? ' ' : ''}</span
          >
        {/each}
      </p>
    </div>
    <svg
      class="scene"
      viewBox="0 0 {W} {H}"
      role="img"
      aria-label={habitCopy.scale[habit.tier]}
      focusable="false"
    >
      <defs>
        <clipPath id="habit-over">
          <path
            d="M0 -40H{W}V{crest + DROP - GAP * r}Q{W / 2} {crest - DROP - GAP * r} 0 {crest +
              DROP -
              GAP * r}Z"
          />
        </clipPath>
        <radialGradient id="habit-glow">
          <stop offset="0" stop-color={look.glow} stop-opacity="0.42" />
          <stop offset="0.45" stop-color={look.glow} stop-opacity="0.13" />
          <stop offset="1" stop-color={look.glow} stop-opacity="0" />
        </radialGradient>
      </defs>
      <circle cx={x} {cy} r={r * 2} fill="url(#habit-glow)" />
      {#each snow as flake, n (n)}
        <circle
          class="falling"
          cx={flake.x * W}
          cy={flake.y * crest}
          r={0.6 + flake.size * 1.1}
          opacity={(0.25 + flake.size * 0.5) * Math.min(1, 0.15 + 1.6 * flake.y)}
        />
      {/each}
      <g clip-path="url(#habit-over)">
        <path class="flake" d={arms} transform="translate({x} {cy})" fill={look.flake} />
      </g>
      <path d={curve(0, H + 1)} fill="#fff" />
      {#each TIERS as tier (tier)}
        {@const at = LOOKS[tier].at * W}
        {@const own = tier === habit.tier}
        <circle
          cx={at}
          cy={hillAt(at, W, crest, DROP) + 13}
          r={own ? 5.5 : 3}
          fill={own ? INK.own : INK.rest}
        />
      {/each}
    </svg>
    <div class="snow">
      <p class="ends" aria-hidden="true">
        <span>{habitCopy.less}</span><span>{habitCopy.more}</span>
      </p>
      {#if link !== undefined}
        {#if open}
          <div class="pills" role="group" bind:this={pills} aria-label={habitCopy.button}>
            {#each ['story', 'chat'] as const as kind (kind)}
              <button class="pill" type="button" data-habit={kind} onclick={() => void share(kind)}>
                {words(kind)}
              </button>
            {/each}
          </div>
        {:else}
          <button class="pill" type="button" data-habit="open" onclick={show}>
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M8 2.5v7.25M5.25 5.25L8 2.5l2.75 2.75" />
              <path d="M4.75 7.75h-.5v5.75h7.5V7.75h-.5" />
            </svg>
            {habitCopy.button}
          </button>
        {/if}
      {/if}
    </div>
  </section>
{/if}

<style>
  /* A widget of its own in the panel: the same in light and dark, as the share cards are. */
  .habit {
    position: relative;
    flex: none;
    margin-top: var(--section);
    overflow: hidden;
    color: #fff;
    /* Snow under its lowest corners too: night there would edge them dark on a light panel. */
    background:
      linear-gradient(#bdd9ee, #bdd9ee) bottom / 100% 28px no-repeat,
      linear-gradient(var(--night-top), var(--night-low) 62%);
    border-radius: 24px;
    isolation: isolate;
  }

  /* The night's edge against a black panel. */
  .habit::after {
    position: absolute;
    inset: 0;
    pointer-events: none;
    content: '';
    border-radius: inherit;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.09);
  }

  p {
    margin: 0;
  }

  .sky {
    padding: 20px 18px 0;
  }

  .phrase {
    font: 700 34px / 36px var(--font-sans);
    letter-spacing: -0.035em;
    text-wrap: balance;
  }

  .phrase.is-short {
    font-size: 42px;
    line-height: 44px;
    letter-spacing: -0.042em;
  }

  /* Every phrase keeps to two lines on the narrowest phones, with room to spare: the same letters
     are a hair wider in one browser than in another. */
  @media (max-width: 345px) {
    .phrase:not(.is-short) {
      font-size: 30px;
      line-height: 32px;
    }
  }

  .proof {
    margin-top: 10px;
    font: 500 14px / 20px var(--font-sans);
    color: #a9b8c6;
    text-wrap: balance;
  }

  .proof b {
    font-weight: 600;
    color: #fff;
    white-space: nowrap;
  }

  .sentence {
    display: block;
  }

  @media (min-width: 720px) {
    .proof {
      font-size: 15px;
      line-height: 22px;
    }
  }

  .scene {
    display: block;
    width: 100%;
    margin-bottom: -1px;
    overflow: visible;
  }

  .falling {
    fill: #fff;
  }

  .flake {
    filter: drop-shadow(0 0 7px color-mix(in srgb, var(--glow) 55%, transparent));
  }

  .snow {
    position: relative;
    padding: 1px 16px 16px;
    background: linear-gradient(#fff, #f3f9fd 40%, #bdd9ee);
  }

  .ends {
    display: flex;
    justify-content: space-between;
    padding: 2px 4px 14px;
    font: 600 13px / 18px var(--font-sans);
    color: #3d566b;
  }

  .pills {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .pill {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 46px;
    padding: 0 12px;
    font: 600 16px / 20px var(--font-sans);
    color: #fff;
    cursor: pointer;
    background: #0b1b2a;
    border: 0;
    border-radius: 999px;
    transition: background-color 120ms linear;
  }

  .pill:hover {
    background: #173148;
  }

  .pill:focus-visible {
    outline: 2px solid #0b84cc;
    outline-offset: 2px;
  }

  .pill svg {
    flex: none;
    width: 17px;
    height: 17px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* Once, as it comes in: the snowflake rises behind the hill. */
  @media (prefers-reduced-motion: no-preference) {
    .flake {
      animation: rise 700ms cubic-bezier(0.2, 0.9, 0.25, 1) both;
    }

    @keyframes rise {
      from {
        opacity: 0;
        translate: 0 40px;
      }
    }
  }
</style>
