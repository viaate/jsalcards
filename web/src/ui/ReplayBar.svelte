<script lang="ts">
  import { copy } from '../copy';
  import { format } from '../copy-format';
  import type { LocalDate } from '../types/generated';

  interface Props {
    /** The past day the map shows. */
    day: LocalDate;
    /** Back to live. */
    onexit: () => void;
    /**
     * Each new value draws the bar anew, as a new element (App.svelte: a
     * theme that sets it in another face), so no word is seen to move; the
     * way back keeps the keyboard if it had it.
     */
    drawn?: number;
  }

  let { day, onexit, drawn = 0 }: Props = $props();

  /** Whether the way back had the keyboard as the bar was last drawn anew. */
  let refocus = false;
  let lastDrawn: number | null = null;
  $effect.pre(() => {
    if (drawn === lastDrawn) return;
    lastDrawn = drawn;
    const focused = document.activeElement;
    refocus = focused instanceof HTMLElement && focused.matches('.replay .exit');
  });

  /** The new way back takes the keyboard where the old one had it. */
  function keepFocus(button: HTMLButtonElement): void {
    if (!refocus) return;
    refocus = false;
    button.focus();
  }

  /** Back to live; the keyboard goes on from the menu's button, where a day is picked. */
  function exit(): void {
    onexit();
    document.querySelector<HTMLElement>('.menu-button')?.focus();
  }
</script>

<!--
  In the update time's place while a past day is on the map: the day, with
  its weekday and year, and the way back to live. No dot, no box: words over
  the map, as the update time is. Where the strip has no room for it, it sits
  under the search field instead, on one line.
-->
{#key drawn}
  <p class="updated replay" role="status" aria-live="polite">
    <span class="day">{format.replayLine(day)}</span>
    <button class="exit" type="button" onclick={exit} {@attach keepFocus}>{copy.replay.exit}</button
    >
  </p>
{/key}

<style>
  .replay {
    position: absolute;
    top: calc(var(--inset-top) + var(--edge));
    /* Left of the account control's room, in a build that has one (index.html). */
    right: calc(var(--inset-right) + var(--edge) + var(--account-room, 0px));
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    column-gap: 12px;
    align-items: center;
    justify-content: flex-end;
    height: var(--bar-height);
    margin: 0;
    padding: 0 2px;
    font-size: 13px;
    font-weight: 450;
    line-height: 16px;
    color: var(--text-1);
    text-align: right;
    pointer-events: none;
    text-shadow:
      0 0 2px var(--halo),
      0 0 8px var(--halo);
    animation: appear 320ms ease-out both;
  }

  .day {
    white-space: nowrap;
  }

  .exit {
    position: relative;
    margin: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    white-space: nowrap;
    text-decoration: underline;
    text-decoration-color: var(--text-3);
    text-underline-offset: 3px;
    text-shadow: inherit;
    cursor: pointer;
    background: none;
    border: 0;
    pointer-events: auto;
  }

  /* A thumb's worth of target around the words. */
  .exit::after {
    position: absolute;
    inset: -12px -6px;
    content: '';
  }

  .exit:focus-visible {
    border-radius: 2px;
    outline: 1px solid var(--text-2);
    outline-offset: 3px;
  }

  @media (hover: hover) {
    .exit:hover {
      text-decoration-color: var(--text-1);
    }
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  /* Beside the field, the menu's button and the mode switch, in the update time's room. */
  @media (min-width: 1160px) {
    .replay {
      max-width: calc(
        100vw - var(--inset-left) - var(--inset-right) - 2 * var(--edge) - var(--brand-width) - 2 *
          var(--brand-gap) - var(--field-width) - var(--menu-room) - var(--switch-room) -
          var(--account-room, 0px)
      );
    }
  }

  /* Narrower: one line under the strip, at its right end, as the update time is. */
  @media (max-width: 1159px) {
    .replay {
      top: calc(var(--inset-top) + var(--edge) + var(--brand-stack) + var(--bar-height) + 6px);
      right: calc(var(--inset-right) + var(--edge));
      height: auto;
      min-height: 20px;
      padding: 0 2px 0 0;
    }
  }

  @media (max-width: 719px) {
    .replay {
      left: calc(var(--inset-left) + var(--edge));
    }
  }

  /*
    Whole out of sight under what opens over it on a phone, as the update time is.
  */
  @media (max-width: 719px) {
    :global(.stage:has(.grip[aria-expanded='true'], .menu, .results)) .replay {
      visibility: hidden;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .replay {
      animation: none;
    }
  }
</style>
