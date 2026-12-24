<script lang="ts">
  import { accountFormat, adminCopy } from '../copy-account';
  import {
    PARITY_VERDICTS,
    TRIAL_MEASURES,
    better,
    freshStart,
    lastChange,
    newestShowed,
    ruleCounted,
    testOn,
    type Trial,
    type TrialHistory,
    type TrialMeasure,
    type TrialRuleLine,
    type TrialSide,
    type TrialStorm,
  } from './competitor';
  import { causeSaid, reasonSaid } from './trial-words';

  interface Props {
    trial: Trial;
  }

  let { trial }: Props = $props();

  const copy = adminCopy.competitor.trial;
  const groups = adminCopy.competitor.groups as Readonly<Record<string, string>>;
  const measureNames = copy.measures as Readonly<Record<string, string>>;
  const COUNTS = ['calls50', 'calls90', 'calls99'] as const;
  const PERCENTS: ReadonlySet<TrialMeasure> = new Set(['prec50', 'prec90', 'prec99']);

  function value(name: TrialMeasure, side: TrialSide): string {
    return valueOf(name, side.values[name]);
  }

  function valueOf(name: TrialMeasure, found: number | null): string {
    if (found === null) return '';
    if (PERCENTS.has(name)) return accountFormat.share(found);
    if (name === 'fa_at_a_recall') return accountFormat.number(Math.round(found));
    return accountFormat.score(found);
  }

  function region(name: string): string {
    return groups[name] ?? name;
  }

  /** "Evening before" or "Morning of": an issue's code in words. */
  function issue(name: string): string {
    return adminCopy.competitor.groups[name === 'evening' ? 'evening' : 'morning'];
  }

  /** The parity causes in words, two raw causes with the same words as one. */
  const causes = $derived(
    (trial.parity?.causes ?? [])
      .map(([cause]) => causeSaid(cause))
      .filter((text, i, all) => all.indexOf(text) === i),
  );

  /** How many issues a cause's words explain. */
  function explained(text: string): number {
    return (trial.parity?.causes ?? [])
      .filter(([cause]) => causeSaid(cause) === text)
      .reduce((sum, [, n]) => sum + n, 0);
  }

  function storm(item: TrialStorm): string {
    return `${region(item.region)} · ${accountFormat.scoredDay(item.first)}`;
  }

  function action(name: string): string {
    if (name === 'switch') return copy.actions.switch;
    if (name === 'revert') return copy.actions.revert;
    if (name === 'dropped') return copy.actions.dropped;
    return freshStart(name) ? copy.actions.fresh : copy.actions.other;
  }

  /** A switch's line: when, what, and the day it was checked through, a dot between each. */
  function entryLine(entry: TrialHistory): string {
    const parts = [accountFormat.when(entry.at), action(entry.action)];
    if (entry.through !== null) {
      parts.push(`${copy.checked} ${accountFormat.scoredDay(entry.through)}`);
    }
    return parts.join(' · ');
  }

  function brier(found: number | null): string {
    return found === null ? '' : accountFormat.score(found);
  }

  function now(line: TrialRuleLine): string {
    const found = line.value;
    // Nothing counted on the line yet: no "None" ahead or behind, no empty scores, only its count.
    if (!ruleCounted(line)) return found === 0 && line.need !== null ? accountFormat.number(0) : '';
    if (line.name === 'measures') {
      return line.blocks.length === 0
        ? copy.noBlock
        : line.blocks.map((name) => measureNames[name] ?? name).join(' · ');
    }
    if (found === null) return '';
    if (typeof found === 'number') {
      return line.name.startsWith('gain')
        ? accountFormat.signedScore(found)
        : accountFormat.number(found);
    }
    return `${copy.a} ${brier(found[0])} · ${copy.c} ${brier(found[1])}`;
  }

  /**
   * The rule line's state: met, not met, or nothing counted yet (never "Not met" for none). A
   * gain's range is over storms or days, and needs two: with rows scored and no range, they are
   * all of one storm (or one day), so that is what it says, not "nothing counted".
   */
  function state(line: TrialRuleLine): string {
    if (line.met) return copy.met;
    if (ruleCounted(line)) return copy.notMet;
    if (trial.rows > 0 && line.value === null) {
      if (line.name === 'gain_storms') return copy.oneStorm;
      if (line.name === 'gain_days') return copy.oneDay;
    }
    return copy.nothingYet;
  }

  /** The second key's two conditions, as the rule's lines are shown (none without its numbers). */
  const keyLines = $derived.by(() => {
    const key = trial.fairKey;
    if (key === null || key === 'unscored') return [];
    return [
      {
        name: copy.key.storms,
        now: accountFormat.number(key.storms),
        need: accountFormat.number(key.needStorms),
        counted: key.storms > 0,
        met: key.storms >= key.needStorms,
      },
      {
        name: copy.key.gain,
        now: key.low === null ? '' : accountFormat.signedScore(key.low),
        need: '',
        counted: key.low !== null,
        met: key.low !== null && key.low > 0,
      },
    ];
  });

  /** On or off the public site, said only where the switch file and the newest issue agree. */
  const site = $derived(testOn(trial));

  /**
   * Under "Off", while the rule decides, some line of it is not met and the switch's newest entry
   * is not a switch back: off is where the test starts, the default until the rule is met over the
   * whole country (stage 3 serves the test version on a part, and the measures on that part decide
   * nothing), never a side named ahead. A met rule waiting on its second look says only "Off".
   */
  const siteLabel = $derived.by(() => {
    if (site === 'on') return copy.site.labelOn;
    return site === 'off' &&
      trial.killSwitch !== 'off' &&
      trial.history.at(-1)?.action !== 'revert' &&
      trial.rule.some((line) => !line.met)
      ? copy.site.labelDefault
      : copy.site.label;
  });

  /**
   * Why the page can't tell: what the switch file says, then what the newest issue showed, then a
   * kill switch that is off. A run that did not score the trial at all wrote neither, and says so
   * above.
   */
  const unsure = $derived.by(() => {
    if (site !== 'unknown' || (trial.served === null && !trial.switchUnread)) return [];
    const said = copy.unsure;
    const showed = newestShowed(trial);
    const lines = [
      trial.served === 'C'
        ? said.switchOn
        : trial.served === 'A'
          ? said.switchOff
          : said.switchUnread,
      showed === 'test'
        ? said.showedTest
        : showed === 'usual'
          ? said.showedUsual
          : trial.serving === null
            ? said.notSaid
            : said.noRecord,
    ];
    if (trial.killSwitch === 'off') lines.push(said.killed);
    return lines;
  });

  /** When the switch last changed; before it ever has, when the test began or started fresh. */
  const since = $derived.by(() => {
    const at = lastChange(trial.history);
    if (at !== null) return { at, label: copy.since.changed };
    const fresh = trial.history.some((entry) => freshStart(entry.action));
    return { at: trial.since, label: fresh ? copy.since.fresh : copy.since.began };
  });
</script>

<section class="trial" data-testid="competitor-trial">
  <h4>{copy.title}</h4>
  <p class="naming" data-testid="competitor-trial-legend">{copy.legend}</p>
  <p class="muted intro">{copy.intro}</p>
  {#if trial.failed && !trial.switchUnread}
    <p class="muted" data-testid="competitor-trial-failed">{copy.failed}</p>
  {/if}
  <div class="tiles">
    <div class="tile" data-testid="competitor-trial-switch">
      <span class="value">{copy.site[site]}</span><span class="label">{siteLabel}</span>
    </div>
    {#if since.at !== null}
      <div class="tile" data-testid="competitor-trial-since">
        <span class="value small">{accountFormat.when(since.at)}</span><span class="label"
          >{since.label}</span
        >
      </div>
    {/if}
    {#if trial.checkedThrough !== null || !trial.failed}
      <div class="tile">
        <span class="value small"
          >{trial.checkedThrough === null
            ? ''
            : accountFormat.scoredDay(trial.checkedThrough)}</span
        ><span class="label">{copy.checked}</span>
      </div>
    {/if}
    {#if trial.killSwitch !== null}
      <div class="tile">
        <span class="value small">{trial.killSwitch === 'off' ? copy.killOff : copy.killAuto}</span
        ><span class="label">{copy.killSwitch}</span>
      </div>
    {/if}
  </div>
  {#if unsure.length > 0}
    <p class="note" data-testid="competitor-trial-unsure">{unsure.join(' ')}</p>
  {/if}
  {#if newestShowed(trial) === 'usual' && trial.servingWhy !== null}
    <p class="muted intro" data-testid="competitor-trial-why">
      {copy.servingWhy}: {reasonSaid(trial.servingWhy)}
    </p>
  {/if}
  {#if trial.served === 'C'}
    <p class="note" data-testid="competitor-trial-stage">{copy.ruleMet}</p>
  {/if}
  {#if trial.heldBack !== null}
    <p class="note" data-testid="competitor-trial-held-back">
      {trial.rule.every((line) => line.met) ? copy.key.heldBack : copy.key.notNow}
      {copy.key.since}: {accountFormat.scoredDay(trial.heldBack)}
    </p>
  {/if}
  {#if trial.held}
    <p class="muted">{copy.held}</p>
  {/if}
  {#if trial.gaveUp.length > 0}
    <p class="muted">
      {copy.gaveUp}: {trial.gaveUp.map((day) => accountFormat.scoredDay(day)).join(' · ')}
    </p>
  {/if}

  {#if trial.where !== null}
    {@const where = trial.where}
    {@const serves = where.served === 'C'}
    {@const kept = serves ? copy.where.kept : copy.where.keptWould}
    <div data-testid="competitor-trial-where-block">
      <h4 data-testid="competitor-trial-where-title">
        {serves ? copy.where.titleServes : copy.where.titleWould}
      </h4>
      <p class="muted intro">{copy.where.intro}</p>
      <p class="muted">
        {accountFormat.scoredDay(where.day)} · {issue(where.issue)} · {kept}: {accountFormat.number(
          where.atA,
        )} / {accountFormat.number(where.rows)}
      </p>
      <div class="scroll">
        <table data-testid="competitor-trial-where">
          <thead>
            <tr>
              <th>{copy.where.state}</th>
              <th>{copy.where.active}</th>
              <th>{kept}</th>
              <th>{serves ? copy.where.inside : copy.where.insideWould}</th>
              <th>{copy.where.days}</th>
              <th>{copy.where.neff}</th>
              <th>{copy.where.key}</th>
              <th>{copy.where.why}</th>
            </tr>
          </thead>
          <tbody>
            {#each where.states as line (line.state)}
              <tr>
                <th scope="row">{line.state}</th>
                <td>{accountFormat.number(line.active)}</td>
                <td>{accountFormat.number(line.atA)}</td>
                <td>{line.inside === 0 ? '' : accountFormat.number(line.inside)}</td>
                <td>{line.days === null ? '' : accountFormat.number(line.days)}</td>
                <td>{line.neff === null ? '' : accountFormat.tenths(line.neff)}</td>
                <td>{line.key === null ? '' : accountFormat.signedKey(line.key)}</td>
                <td class="why" class:best={line.why === 'serves'}
                  >{line.why === 'serves'
                    ? serves
                      ? copy.where.serves
                      : copy.where.would
                    : reasonSaid(line.why)}</td
                >
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if trial.servedShare !== null}
        {@const share = trial.servedShare}
        <h4>{serves ? copy.where.shareServes : copy.where.share}</h4>
        {#if share.a === null || share.c === null}
          <p class="muted" data-testid="competitor-trial-no-share">
            {serves ? copy.where.noShareServes : copy.where.noShareWould}
          </p>
        {:else}
          {@const a = share.a}
          {@const c = share.c}
          <div class="tiles">
            <div class="tile">
              <span class="value">{accountFormat.number(share.rows)}</span><span class="label"
                >{copy.where.rows}</span
              >
            </div>
            {#if share.rowShare !== null}
              <div class="tile">
                <span class="value">{accountFormat.share(share.rowShare)}</span><span class="label"
                  >{copy.where.rowShare}</span
                >
              </div>
            {/if}
            {#if share.schoolShare !== null}
              <div class="tile">
                <span class="value">{accountFormat.share(share.schoolShare)}</span><span
                  class="label">{copy.where.schoolShare}</span
                >
              </div>
            {/if}
          </div>
          <div class="scroll">
            <table data-testid="competitor-trial-where-measures">
              <thead>
                <tr><th>{copy.measure}</th><th>{copy.a}</th><th>{copy.c}</th></tr>
              </thead>
              <tbody>
                {#each TRIAL_MEASURES as name (name)}
                  <tr>
                    <th scope="row">{copy.measures[name]}</th>
                    <td class:best={better(name, a[name], c[name])}>{valueOf(name, a[name])}</td>
                    <td class:best={better(name, c[name], a[name])}>{valueOf(name, c[name])}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      {/if}
      {#if trial.movedLast6 !== null}
        {@const last6 = trial.movedLast6}
        {#if last6.underC.rows > 0}
          <p class="muted" data-testid="competitor-trial-moved">
            {copy.where.moved}: {accountFormat.number(last6.underC.moved)} / {accountFormat.number(
              last6.underC.rows,
            )} · {copy.where.movedStorms}: {accountFormat.number(last6.underC.storms)}
          </p>
        {/if}
        {#if last6.underA.rows > 0}
          <p class="muted" data-testid="competitor-trial-differ">
            {copy.where.differ}: {accountFormat.number(last6.underA.differ)} / {accountFormat.number(
              last6.underA.rows,
            )} · {copy.where.differStorms}: {accountFormat.number(last6.underA.storms)}
          </p>
        {/if}
      {/if}
    </div>
  {/if}

  {#if trial.a === null || trial.c === null}
    <!-- A run that held writes its checked-through day and no numbers: the held line says why,
    and "No finished storm day yet" would not be true of the days before it. Nor does a run that
    did not score the trial know what was checked: the line above says so. -->
    {#if trial.checkedThrough === null ? !trial.failed : !trial.held}
      <p class="muted">{trial.checkedThrough === null ? copy.notChecked : copy.none}</p>
    {/if}
  {:else}
    {@const a = trial.a}
    {@const c = trial.c}
    <h4>{copy.ruleRows}</h4>
    <div class="scroll">
      <table data-testid="competitor-trial-measures">
        <thead>
          <tr><th>{copy.measure}</th><th>{copy.a}</th><th>{copy.c}</th><th>{copy.verdict}</th></tr>
        </thead>
        <tbody>
          {#each TRIAL_MEASURES as name (name)}
            {@const verdict = trial.verdicts[name]}
            <tr>
              <th scope="row">{copy.measures[name]}</th>
              <td class:best={better(name, a.values[name], c.values[name])}>{value(name, a)}</td>
              <td class:best={better(name, c.values[name], a.values[name])}>{value(name, c)}</td>
              <td>{verdict === undefined ? '' : copy.verdicts[verdict]}</td>
            </tr>
          {/each}
          {#each COUNTS as name (name)}
            <tr>
              <th scope="row">{copy[name]}</th>
              <td>{accountFormat.number(Math.round(a[name]))}</td>
              <td>{accountFormat.number(Math.round(c[name]))}</td>
              <td></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <div class="tiles">
      <div class="tile">
        <span class="value">{accountFormat.number(trial.rows)}</span><span class="label"
          >{copy.rows}</span
        >
      </div>
      <div class="tile">
        <span class="value">{accountFormat.number(trial.closingStorms.length)}</span><span
          class="label">{copy.closingStorms}</span
        >
      </div>
      <div class="tile">
        <span class="value">{accountFormat.number(trial.closedDistrictDays)}</span><span
          class="label">{copy.closedDistrictDays}</span
        >
      </div>
      {#if trial.gain !== null && trial.gain.value !== null}
        <div class="tile">
          <span class="value">{accountFormat.signedScore(trial.gain.value)}</span><span
            class="label">{copy.gain}</span
          >
        </div>
      {/if}
      {#if trial.gain?.storms}
        <div class="tile">
          <span class="value small"
            >{accountFormat.scoreRange(trial.gain.storms[0], trial.gain.storms[1])}</span
          ><span class="label">{copy.stormRange}</span>
        </div>
      {/if}
      {#if trial.gain?.days}
        <div class="tile">
          <span class="value small"
            >{accountFormat.scoreRange(trial.gain.days[0], trial.gain.days[1])}</span
          ><span class="label">{copy.dayRange}</span>
        </div>
      {/if}
    </div>

    <div class="scroll">
      <table data-testid="competitor-trial-groups">
        <thead>
          <tr>
            <th></th>
            <th>{copy.rows}</th>
            <th>{copy.closingStorms}</th>
            <th>{copy.a}</th>
            <th>{copy.c}</th>
          </tr>
        </thead>
        <tbody>
          {#if trial.missouri !== null}
            <tr>
              <th scope="row">{copy.missouri}</th>
              <td>{accountFormat.number(trial.missouri.rows)}</td>
              <td>{accountFormat.number(trial.missouri.closingStorms)}</td>
              <td>{brier(trial.missouri.a)}</td>
              <td>{brier(trial.missouri.c)}</td>
            </tr>
          {/if}
          {#if trial.last6 !== null}
            <tr>
              <th scope="row">{copy.last6}</th>
              <td></td>
              <td>{accountFormat.number(trial.last6.storms.length)}</td>
              <td>{brier(trial.last6.a)}</td>
              <td>{brier(trial.last6.c)}</td>
            </tr>
          {/if}
        </tbody>
      </table>
    </div>
    {#if trial.last6 !== null && trial.last6.storms.length > 0}
      <p class="muted storms">
        {copy.last6}: {trial.last6.storms.map((item) => storm(item)).join(', ')}
      </p>
    {/if}

    {#if trial.board !== null}
      {@const board = trial.board}
      <h4>{copy.boardRows}</h4>
      <div class="scroll">
        <table data-testid="competitor-trial-board">
          <thead>
            <tr><th>{copy.measure}</th><th>{copy.a}</th><th>{copy.b}</th><th>{copy.c}</th></tr>
          </thead>
          <tbody>
            {#each TRIAL_MEASURES as name (name)}
              <tr>
                <th scope="row">{copy.measures[name]}</th>
                <td>{value(name, board.a)}</td>
                <td>{value(name, board.b)}</td>
                <td>{value(name, board.c)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}

  {#if trial.rule.length > 0}
    <h4>{copy.rule}</h4>
    <div class="scroll">
      <table data-testid="competitor-trial-rule">
        <thead>
          <tr><th></th><th>{copy.now}</th><th>{copy.need}</th><th></th></tr>
        </thead>
        <tbody>
          {#each trial.rule as line (line.name)}
            <tr>
              <th scope="row">{copy.rules[line.name]}</th>
              <td>{now(line)}</td>
              <td>{line.need === null ? '' : accountFormat.number(line.need)}</td>
              <td class:best={line.met} class:muted={!ruleCounted(line)}>{state(line)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  {#if trial.fairKey !== null}
    <h4>{copy.key.title}</h4>
    <p class="muted intro">{copy.key.intro}</p>
    {#if trial.fairKey === 'unscored'}
      <p class="muted" data-testid="competitor-trial-key">{copy.key.unscored}</p>
    {:else}
      <div class="scroll">
        <table data-testid="competitor-trial-key">
          <thead>
            <tr><th></th><th>{copy.now}</th><th>{copy.need}</th><th></th></tr>
          </thead>
          <tbody>
            {#each keyLines as line (line.name)}
              <tr>
                <th scope="row">{line.name}</th>
                <td>{line.now}</td>
                <td>{line.need}</td>
                <td class:best={line.met} class:muted={!line.counted}
                  >{line.met ? copy.met : line.counted ? copy.notMet : copy.nothingYet}</td
                >
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}

  {#if trial.parity !== null}
    {@const parity = trial.parity}
    <h4>{copy.parity.title}</h4>
    <p class="muted intro">{copy.parity.intro}</p>
    {#if parity.verdicts.length === 0}
      <p class="muted">{copy.parity.none}</p>
    {:else}
      <p class="muted" data-testid="competitor-trial-parity-counts">
        {PARITY_VERDICTS.filter((name) => (parity.counts[name] ?? 0) > 0)
          .map((name) => `${copy.parity.verdicts[name]} ${String(parity.counts[name] ?? 0)}`)
          .join(' · ')}
      </p>
      {#if causes.length > 0}
        <p class="muted">
          {copy.parity.causes}: {causes
            .map((text) => `${text} ${String(explained(text))}`)
            .join(' · ')}
        </p>
      {/if}
      <div class="scroll">
        <table data-testid="competitor-trial-parity">
          <thead>
            <tr>
              <th>{copy.parity.day}</th><th>{copy.parity.issue}</th><th>{copy.parity.verdict}</th
              ><th>{copy.parity.faults}</th>
            </tr>
          </thead>
          <tbody>
            {#each parity.verdicts as line (`${line.day}|${line.issue}`)}
              <tr>
                <th scope="row">{accountFormat.scoredDay(line.day)}</th>
                <td>{issue(line.issue)}</td>
                <td class:best={line.verdict === 'compared'}
                  >{copy.parity.verdicts[line.verdict]}</td
                >
                <td>{line.faults === 0 ? '' : accountFormat.number(line.faults)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}

  <!-- A run that failed wrote no switches: whether there was one is not known. -->
  {#if !trial.failed}
    <h4>{copy.history}</h4>
    {#if trial.history.length === 0}
      <p class="muted">{copy.noHistory}</p>
    {:else}
      <ul class="history">
        {#each [...trial.history].reverse() as entry (`${entry.at}|${entry.action}`)}
          <li>{entryLine(entry)}</li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

<style>
  .trial {
    margin-top: 24px;
  }

  /* Not "legend": the map's own fixed legend (index.html) takes that class everywhere. */
  .naming {
    margin: 0 0 6px;
    font-size: 13px;
    font-weight: 600;
  }

  .intro,
  .storms {
    margin: 0 0 12px;
    font-size: 13px;
    line-height: 19px;
  }

  .note {
    margin: 0 0 12px;
    font-size: 13px;
  }

  .tiles + p {
    margin-top: 12px;
  }

  .value.small {
    font-size: 15px;
  }

  /* On a phone the table scrolls sideways rather than break a reason into a word a line. */
  .why {
    min-width: 220px;
  }

  td.best {
    font-weight: 600;
  }

  .history {
    margin: 0;
    padding-left: 18px;
    font-size: 13px;
    line-height: 20px;
  }

  h4 {
    margin: 20px 0 8px;
    font-size: 14px;
    font-weight: 600;
  }
</style>
