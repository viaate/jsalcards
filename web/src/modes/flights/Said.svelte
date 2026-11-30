<!--
  A short value on a pill, with its "<1%" said as words to a screen reader ("under 1 percent"), so
  the sign is never read out alone. Text with no "<1%" is drawn as it is.
-->
<script lang="ts">
  import { spoken } from '../../copy-flights';

  let { text }: { text: string } = $props();
  const words = $derived(spoken(text));
</script>

{#if words === text}{text}{:else}<span aria-hidden="true">{text}</span><span class="sr-only"
    >{words}</span
  >{/if}
