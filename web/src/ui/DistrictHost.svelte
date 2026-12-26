<script lang="ts">
  /**
   * The district panel's place on the page's stage (ui/district-host.ts): it
   * shows the view it is handed (DistrictPanel.svelte), or nothing for none,
   * closes it on Escape as the page closes a school's, takes the focus after a
   * pick, and tells the page each time the panel comes or goes, so the map's
   * labels keep clear of it.
   */
  import type { DistrictSchoolView, DistrictView } from '../app/district';
  import DistrictPanel from './DistrictPanel.svelte';

  interface Props {
    onclose: () => void;
    onschool: (school: DistrictSchoolView) => void;
    /** The panel came or went, or the sheet came to rest at another height. */
    onchange: () => void;
    /** The open district's own link (state/url-store.ts shareUrl), or null for none. */
    link?: (() => string | null) | undefined;
  }

  let { onclose, onschool, onchange, link }: Props = $props();

  let view = $state<DistrictView | null>(null);
  let element = $state<HTMLElement>();
  /** The panel takes the focus as it next shows: after a pick, not for a link. */
  let focusNext = false;

  /** Shows this view, or nothing (null); `focus` after a pick. */
  export function show(next: DistrictView | null, focus = false): void {
    view = next;
    if (focus) focusNext = true;
    if (next === null) focusNext = false;
  }

  /** The panel's element while it shows, for the part of the map it leaves in view. */
  export function panel(): HTMLElement | undefined {
    return view === null ? undefined : element;
  }

  const shown = $derived(view !== null);
  let wasShown = false;
  $effect(() => {
    if (shown === wasShown) return;
    wasShown = shown;
    onchange();
  });

  $effect(() => {
    if (view === null || element === undefined || !focusNext) return;
    focusNext = false;
    element.focus({ preventScroll: true });
  });

  /** Escape outside the search field closes the district, as it closes a school. */
  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || view === null) return;
    if (event.target instanceof Element && event.target.closest('.search') !== null) return;
    event.preventDefault();
    onclose();
  }
</script>

<svelte:window {onkeydown} />

{#if view !== null}
  <DistrictPanel {view} {onclose} {onschool} {link} onsettle={onchange} bind:element />
{/if}
