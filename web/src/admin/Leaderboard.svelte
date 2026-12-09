<script lang="ts">
  import type { Services } from '../app/boot';
  import { adminCopy } from '../copy-account';
  import { leaderboardUrl, localToday, parseLeaderboard, type Leaderboard } from './leaderboard';
  import LeaderboardView from './LeaderboardView.svelte';
  import { adminLiveFetch } from './live-read';

  interface Props {
    app: Services | null;
  }

  let { app }: Props = $props();

  const copy = adminCopy.winning;
  let board = $state<Leaderboard | null | undefined>(undefined);
  let today = $state(localToday());

  async function load(services: Services): Promise<void> {
    board = undefined;
    today = localToday();
    const url = leaderboardUrl(services.data.files);
    if (url === null) {
      board = null;
      return;
    }
    try {
      const response = await adminLiveFetch(url, { cache: 'no-cache' });
      board = response.ok ? parseLeaderboard(await response.json()) : null;
    } catch {
      board = null;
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

{#if board === undefined}
  <p class="muted">{copy.loading}</p>
{:else if board === null}
  <p class="muted">{copy.unread}</p>
{:else}
  <LeaderboardView {board} {today} />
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
