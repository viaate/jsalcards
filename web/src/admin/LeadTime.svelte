<script lang="ts">
  import type { Services } from '../app/boot';
  import { adminCopy } from '../copy-account';
  import { localToday } from './leaderboard';
  import { leadTimeUrl, parseLeadTime, type LeadTime } from './leadtime';
  import LeadTimeView from './LeadTimeView.svelte';
  import { adminLiveFetch } from './live-read';

  interface Props {
    app: Services | null;
  }

  let { app }: Props = $props();

  const copy = adminCopy.early;
  let file = $state<LeadTime | null | undefined>(undefined);
  let today = $state(localToday());

  async function load(services: Services): Promise<void> {
    file = undefined;
    today = localToday();
    const url = leadTimeUrl(services.data.files);
    if (url === null) {
      file = null;
      return;
    }
    try {
      const response = await adminLiveFetch(url, { cache: 'no-cache' });
      file = response.ok ? parseLeadTime(await response.json()) : null;
    } catch {
      file = null;
    }
  }

  let started = false;
  $effect(() => {
    if (app !== null && !started) {
      started = true;
      void load(app);
    }
  });
</script>

{#if file === undefined}
  <p class="muted">{copy.loading}</p>
{:else if file === null}
  <p class="muted">{copy.unread}</p>
{:else}
  <LeadTimeView {file} {today} />
{/if}
<button
  class="button refresh"
  type="button"
  onclick={() => {
    if (app !== null) void load(app);
  }}>{copy.refresh}</button
>

<style>
  .refresh {
    margin-top: 16px;
  }
</style>
