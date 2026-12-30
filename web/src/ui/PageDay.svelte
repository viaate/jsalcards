<script lang="ts">
  import type { Attachment } from 'svelte/attachments';

  interface Props {
    /** The page's own lines on its day (app/page-day.ts), or none. */
    parts: readonly HTMLElement[];
  }

  let { parts }: Props = $props();

  /** Puts them in their place here, and leaves them be while they are the same. */
  const hold: Attachment<HTMLElement> = (node) => {
    if (
      parts.length === node.children.length &&
      parts.every((part, i) => node.children[i] === part)
    )
      return;
    node.replaceChildren(...parts);
  };
</script>

<!--
  @component
  What a school's or a district's own page was served with of its day, each line dated and with the
  time it is as of, where its panel's own answer goes: only while the live files cannot be read
  (app/page-day.ts).
-->
{#if parts.length > 0}
  <div class="page-day" data-testid="page-day" {@attach hold}></div>
{/if}

<style>
  .page-day {
    margin: var(--section) 0 0;
    padding-top: var(--section);
    font: var(--type-body);
    color: var(--text-2);
    overflow-wrap: anywhere;
    text-wrap: pretty;
    border-top: 1px solid var(--border-1);
  }

  .page-day :global(:is(p, ul)) {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }

  .page-day :global(h2) {
    margin: var(--row) 0 0;
    font: var(--type-strong);
    color: var(--text-1);
  }

  .page-day > :global(:first-child > :first-child) {
    margin-top: 0;
  }
</style>
