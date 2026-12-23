<script lang="ts">
  import { accountFormat, adminCopy } from '../copy-account';
  import {
    FAIR_CHOICES,
    FAIR_MODELS,
    FAIR_SETS,
    fairVerdict,
    type Fair,
    type FairGap,
    type FairModel,
    type FairScores,
    type FairSide,
  } from './fair';

  interface Props {
    fair: Fair;
  }

  let { fair }: Props = $props();

  const copy = adminCopy.competitor.fair;
  const scoreNames = adminCopy.competitor;
  const LINES: readonly (readonly [string, (side: FairSide) => string])[] = [
    [scoreNames.brier, (side) => accountFormat.score(side.brier)],
    [scoreNames.logLoss, (side) => accountFormat.score(side.logLoss)],
    [copy.order, (side) => (side.order === null ? '' : accountFormat.share(side.order))],
    [scoreNames.mean, (side) => accountFormat.share(side.mean)],
    [copy.calls25, (side) => accountFormat.rightOf(side.right25, side.made25)],
    [copy.calls50, (side) => accountFormat.rightOf(side.right50, side.made50)],
  ];

  const letters = adminCopy.competitor.trial;

  function letter(name: FairModel): string {
    return name === 'A' ? letters.a : name === 'B' ? letters.b : letters.c;
  }

  function verdict(gap: FairGap, scores: FairScores): string {
    const found = fairVerdict(gap, scores, fair);
    if (found === 'few') return copy.few;
    return found === 'unclear' ? copy.unclear : accountFormat.better(letter(found));
  }
</script>

<section class="fair" data-testid="competitor-fair">
  <h4>{copy.title}</h4>
  <p class="letters">{copy.legend}</p>
  <p class="muted intro">{copy.trust}</p>
  <p class="muted intro">{copy.why}</p>
  {#each FAIR_SETS as set (set)}
    {@const scores = fair.sets[set].fair}
    {@const left = fair.leftOut[set]}
    {#if scores !== undefined}
      <div data-testid={`competitor-fair-${set}`}>
        <h5>{copy.sets[set]}</h5>
        <p class="note" data-testid={`competitor-fair-${set}-storms`}>
          {accountFormat.fairStorms(
            scores.closedStorms,
            scores.closingStorms,
            fair.closingStorm,
            fair.minStorms,
          )}
        </p>
        <div class="scroll">
          <table data-testid={`competitor-fair-${set}-gaps`}>
            <thead>
              <tr>
                <th>{copy.compared}</th>
                <th>{copy.verdict}</th>
                <th>{copy.gap}</th>
                <th>{copy.range}</th>
              </tr>
            </thead>
            <tbody>
              {#each scores.gaps as gap (`${gap.of}${gap.less}`)}
                <tr>
                  <th scope="row">{letter(gap.of)} · {letter(gap.less)}</th>
                  <td>{verdict(gap, scores)}</td>
                  <td>{accountFormat.signedScore(gap.brier)}</td>
                  <td
                    >{gap.range === null
                      ? ''
                      : accountFormat.scoreRange(gap.range[0], gap.range[1])}</td
                  >
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <div class="scroll">
          <table data-testid={`competitor-fair-${set}-scores`}>
            <thead>
              <tr>
                <th>{copy.measure}</th>
                {#each FAIR_MODELS[set] as name (name)}<th>{letter(name)}</th>{/each}
              </tr>
            </thead>
            <tbody>
              {#each LINES as [label, show] (label)}
                <tr>
                  <th scope="row">{label}</th>
                  {#each FAIR_MODELS[set] as name (name)}
                    {@const side = scores.sides[name]}
                    <td>{side === undefined ? '' : show(side)}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <div class="scroll">
          <table data-testid={`competitor-fair-${set}-choices`}>
            <thead>
              <tr>
                <th>{copy.choice}</th>
                <th>{scoreNames.rows}</th>
                <th>{scoreNames.closedShare}</th>
                {#each FAIR_MODELS[set] as name (name)}<th>{letter(name)}, {scoreNames.brier}</th
                  >{/each}
              </tr>
            </thead>
            <tbody>
              {#each FAIR_CHOICES as choice (choice)}
                {@const line = fair.sets[set][choice]}
                {#if line !== undefined}
                  <tr>
                    <th scope="row">{copy.choices[choice]}</th>
                    <td>{accountFormat.number(line.rows)}</td>
                    <td>{accountFormat.share(line.closedShare)}</td>
                    {#each FAIR_MODELS[set] as name (name)}
                      {@const side = line.sides[name]}
                      <td>{side === undefined ? '' : accountFormat.score(side.brier)}</td>
                    {/each}
                  </tr>
                {/if}
              {/each}
            </tbody>
          </table>
        </div>
        {#if left.dark + left.part > 0}
          <p class="muted intro" data-testid={`competitor-fair-${set}-left`}>
            {accountFormat.fairLeftOut(left.dark, left.part)}
            {left.dark > 0 ? copy.dark : ''}
          </p>
        {/if}
        <p class="muted intro" data-testid={`competitor-fair-${set}-changed`}>
          {accountFormat.fairChanged(fair.changed, fair.daysSinceChange[set], scores.scoredDays)}
        </p>
      </div>
    {/if}
  {/each}
  <p class="muted intro">{copy.limits}</p>
  <p class="muted intro">{copy.rule}</p>
</section>

<style>
  .fair {
    margin: 0 0 24px;
  }

  .letters,
  .note {
    margin: 0 0 6px;
    font-size: 13px;
    font-weight: 600;
  }

  .intro {
    margin: 0 0 12px;
    font-size: 13px;
    line-height: 19px;
  }

  .scroll {
    margin-bottom: 12px;
  }

  h4,
  h5 {
    margin: 0 0 8px;
    font-size: 14px;
    font-weight: 600;
  }

  h5 {
    margin-top: 16px;
    font-size: 13px;
  }
</style>
