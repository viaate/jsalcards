<!-- A saved trip's Remove, where its panel has no flight card to put TripTools under. -->
<script lang="ts">
  import { tripsCopy } from '../../copy-trips';
  import { removeTrip, type TripsHost } from './trips-host.svelte';
  import type { Trip } from './trips';

  interface Props {
    host: TripsHost;
    trip: Trip;
  }

  let { host, trip }: Props = $props();
</script>

<section class="fl-block">
  <div class="fl-actions">
    <button
      class="fl-action"
      type="button"
      onclick={() => {
        void removeTrip(host, trip.id);
      }}
      data-testid="trip-remove">{tripsCopy.remove}</button
    >
  </div>
  {#if host.note !== null}
    <p class="fl-small" role="status">{host.note}</p>
  {/if}
</section>
