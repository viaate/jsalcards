<!--
  A Flights answer, as Schools' panel gives its chance (ChanceSection.svelte .hero; flights spec
  LR-F9): the big digits with the raised %, the line that says what they are, then every other
  then at most one note right under it, the plain words that say which numbers are the usual rate
  and what they leave out, then every other fact as one block of rows, each a label and its value
  (LR-F18.2), and under them, where the usual note does not say it, that the chance does not count
  the FAA. With no number (an old file, a flight that does not fly that day), the line, in gray
  where the file is old, and its note.
-->
<script lang="ts">
  import { spoken, unbroken, type Fact } from '../../copy-flights';
  import Facts from './Facts.svelte';

  interface Props {
    /** The big digits without their sign ("4", "<1"), or null for none. */
    number: string | null;
    meaning: string;
    rows?: readonly Fact[];
    /** The one note under the headline: which numbers are the usual rate (usualNote), or none. */
    note?: string | null;
    /**
     * A note about the rows, after them: that the chance does not count the FAA row above it, said
     * only where the usual note does not say so already.
     */
    after?: string | null;
    old?: boolean;
    /** A headline of whole sentences with no number: at the size of a row, not of a title. */
    sentences?: boolean;
    testid?: string;
  }

  let {
    number,
    meaning,
    rows = [],
    note = null,
    after = null,
    old = false,
    sentences = false,
    testid,
  }: Props = $props();
</script>

<div class="fl-hero" class:is-old={old} class:is-sentences={sentences} data-testid={testid}>
  {#if number !== null}
    <p class="fl-hero-number" aria-hidden="true">{number}<span class="fl-hero-pct">%</span></p>
  {/if}
  <p class="fl-hero-meaning">
    {#if number !== null}<span class="sr-only">{spoken(`${number}%`)}</span>{/if}
    {unbroken(meaning)}
  </p>
  {#if note !== null}<p class="fl-note fl-hero-note" data-testid="flights-usual">
      {unbroken(note)}
    </p>{/if}
  <Facts {rows} block />
  {#if after !== null}<p class="fl-note fl-hero-after" data-testid="flights-faa-note">
      {unbroken(after)}
    </p>{/if}
</div>
