<script lang="ts">
  import { accountFormat, adminCopy } from '../copy-account';
  import type { ZipDay } from './competitor';

  interface Props {
    title: string;
    rows: readonly ZipDay[];
  }

  let { title, rows }: Props = $props();

  const copy = adminCopy.competitor;

  function issueName(issue: string): string {
    return issue === 'evening' ? copy.groups.evening : copy.groups.morning;
  }
</script>

<!-- A list of ZIP code days on the Competitor tab: a side's worst misses or the competitor's wins. -->
{#if rows.length > 0}
  <h4>{title}</h4>
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>{copy.day}</th>
          <th>{copy.issue}</th>
          <th>{copy.zip}</th>
          <th>{copy.state}</th>
          <th>{copy.closed}</th>
          <th>{copy.ours}</th>
          <th>{copy.theirs}</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as row (`${row.day}|${row.issue}|${row.zip}`)}
          <tr>
            <td>{accountFormat.listedDay(row.day)}</td>
            <td>{issueName(row.issue)}</td>
            <td>{row.zip}</td>
            <td>{row.state ?? ''}</td>
            <td>{row.closed ? copy.yes : copy.no}</td>
            <td>{accountFormat.percent(row.ours)}</td>
            <td>{accountFormat.percent(row.theirs)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  h4 {
    margin: 20px 0 8px;
    font-size: 14px;
    font-weight: 600;
  }
</style>
