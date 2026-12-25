<!--
  The owner's post page (post.html, snowlightmap.com/post): type a town, get the words, the
  picture and the link to send by hand. Nothing links to it, and nothing is sent from here.
-->
<script lang="ts">
  import type { SearchOption } from '../app/search';
  import { hereText, postCopy, postCount, wordsOf, xLength } from '../copy-post';
  import type { Reading } from './services';

  let text = $state('');
  let options = $state<readonly SearchOption[] | null>(null);
  let reading = $state.raw<Reading | null>(null);
  let telling = $state<'closings' | 'chance'>('closings');
  let kind = $state<'reply' | 'post'>('reply');
  let words = $state('');
  let message = $state('');
  let note = $state('');
  let picture = $state.raw<{
    readonly url: string;
    readonly file: File;
    readonly alt: string;
  } | null>(null);
  /** What was copied last ('words', 'link' or an account), and whether it was. */
  let copied = $state.raw<{ readonly what: string; readonly ok: boolean } | null>(null);
  /** How many of the story's districts the words name. */
  let named = $state(0);
  let picked = false;
  /** Whether `options` are for the text as it stands, and whether Enter was pressed before they were. */
  let settled = false;
  let entered = false;
  /**
   * What the sender made of each text the page wrote, by that text. Each choice keeps its own as
   * long as the page would write the same there, until another place is picked.
   */
  let edits: Readonly<Record<string, string>> = {};
  let written = '';
  let place = '';
  /** Each pick's turn: what lands after a newer one is dropped. */
  let turn = 0;

  const services = import('./services').then(({ openServices }) =>
    openServices((found) => {
      if (picked) return;
      options = found;
      settled = true;
      const first = found?.[0];
      if (entered && first !== undefined) void pick(first);
    }),
  );

  const line = $derived(reading === null ? '' : hereText(reading.stories.here));
  const told = $derived(reading?.stories[telling] ?? null);
  const accounts = $derived([
    ...new Set((told?.accounts ?? []).slice(0, named).filter((account) => account !== null)),
  ]);
  const canShare = $derived(
    picture !== null &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [picture.file] }),
  );

  function clear(): number {
    reading = null;
    note = '';
    dropPicture();
    return ++turn;
  }

  function typed(): void {
    clear();
    picked = settled = entered = false;
    message = '';
    void services.then((app) => {
      app.search(text);
    });
  }

  function dropPicture(): void {
    if (picture !== null) URL.revokeObjectURL(picture.url);
    picture = null;
  }

  function writeWords(): void {
    if (told === null) return;
    ({ text: written, named } = wordsOf(kind, told.story));
    words = edits[written] ?? written;
    copied = null;
  }

  /** An emptied box is no edit: the page's words come back to it. */
  function edited(now: string): void {
    edits = { ...edits, [written]: now.trim() === '' ? written : now };
  }

  function enter(): void {
    const first = options?.[0];
    if (!settled) entered = true;
    else if (first !== undefined) void pick(first);
  }

  async function pick(option: SearchOption): Promise<void> {
    const mine = clear();
    picked = true;
    options = null;
    const at = `${option.name}, ${option.sub}`;
    if (at !== place) edits = {};
    place = at;
    message = postCopy.reading;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    try {
      const read = await (await services).read(option);
      if (mine !== turn) return;
      if (read === 'stale') message = postCopy.stale;
      else if (read === 'no-schools') message = postCopy.noSchools;
      else if (read.stories.closings === null && read.stories.chance === null) {
        const here = hereText(read.stories.here);
        const both =
          here === postCopy.noClosings ? postCopy.nothing : `${here} ${postCopy.noChance}`;
        message = `${both} ${read.stories.wait ?? ''}`.trim();
      } else {
        reading = read;
        show(read.stories.closings === null ? 'chance' : 'closings');
      }
    } catch (error) {
      console.warn(error);
      if (mine === turn) message = postCopy.stale;
    }
  }

  function show(which: 'closings' | 'chance'): void {
    telling = which;
    writeWords();
    void draw();
  }

  async function draw(): Promise<void> {
    if (reading === null || told === null) return;
    const mine = ++turn;
    dropPicture();
    note = '';
    message = postCopy.drawing;
    try {
      const made = await (await services).picture(reading, told);
      if (mine !== turn) return;
      picture = { url: URL.createObjectURL(made.file), file: made.file, alt: made.alt };
      note = made.map ? '' : postCopy.noMap;
      message = '';
    } catch (error) {
      console.warn(error);
      if (mine === turn) message = postCopy.noPicture;
    }
  }

  async function share(): Promise<void> {
    if (picture === null) return;
    try {
      await navigator.share({ files: [picture.file], text: words });
    } catch {
      // Closed without sending.
    }
  }

  async function copy(what: string, value: string): Promise<void> {
    let ok = true;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      ok = false;
      if (what === 'words') note = postCopy.copyFailed;
    }
    const said = { what, ok };
    copied = said;
    setTimeout(() => {
      if (copied === said) copied = null;
    }, 2000);
  }

  /** What a copy button says: `label`, or for two seconds how the copy went. */
  function copyLabel(what: string, label: string): string {
    if (copied?.what !== what) return label;
    return copied.ok ? postCopy.copied : postCopy.notCopied;
  }
</script>

<main>
  <h1>{postCopy.title}</h1>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      enter();
    }}
  >
    <input
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      autocapitalize="words"
      spellcheck="false"
      aria-label={postCopy.field}
      placeholder={postCopy.field}
      bind:value={text}
      oninput={typed}
      onfocus={(event) => {
        event.currentTarget.select();
      }}
    />
  </form>

  {#if options !== null}
    {#if options.length === 0}
      <p class="quiet">{postCopy.none}</p>
    {:else}
      <ul>
        {#each options as option (option.id)}
          <li>
            <button type="button" class="row" onclick={() => void pick(option)}>
              <span>{option.name}</span>
              <span class="quiet">{option.sub}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}

  <p class="quiet" role="status">{message}</p>

  {#if told !== null}
    {#if line !== ''}<p class="quiet">{line}</p>{/if}
    {#if reading?.stories.closings && reading.stories.chance}
      <div class="switch" role="group" aria-label={postCopy.stories}>
        <button
          type="button"
          aria-pressed={telling === 'closings'}
          onclick={() => {
            show('closings');
          }}>{postCopy.closings}</button
        >
        <button
          type="button"
          aria-pressed={telling === 'chance'}
          onclick={() => {
            show('chance');
          }}>{postCopy.chance}</button
        >
      </div>
    {/if}
    <div class="picture">
      {#if picture !== null}<img src={picture.url} alt={picture.alt} />{/if}
    </div>
    {#if note !== ''}<p class="quiet">{note}</p>{/if}
    <div class="switch" role="group" aria-label={postCopy.kinds}>
      <button
        type="button"
        aria-pressed={kind === 'reply'}
        onclick={() => {
          kind = 'reply';
          writeWords();
        }}>{postCopy.reply}</button
      >
      <button
        type="button"
        aria-pressed={kind === 'post'}
        onclick={() => {
          kind = 'post';
          writeWords();
        }}>{postCopy.post}</button
      >
    </div>
    <textarea
      aria-label={postCopy.words}
      rows={kind === 'reply' ? 4 : 9}
      bind:value={words}
      oninput={(event) => {
        edited(event.currentTarget.value);
      }}></textarea>
    <p class="quiet count" class:over={xLength(words) > 280}>{postCount(words)}</p>
    {#if accounts.length > 0}
      <ul class="accounts" aria-label={postCopy.accounts}>
        {#each accounts as account (account)}
          <li>
            <button type="button" onclick={() => void copy(account, postCopy.account(account))}>
              <span>{postCopy.account(account)}</span>
              <span class="quiet">{copyLabel(account, postCopy.copy)}</span>
            </button>
            <a href={`https://x.com/${account}`} target="_blank" rel="noopener"
              >{postCopy.seeAccount}</a
            >
          </li>
        {/each}
      </ul>
    {/if}
    {#if canShare}
      <button type="button" class="main" onclick={() => void share()}>{postCopy.share}</button>
    {/if}
    <div class="pair">
      <button type="button" onclick={() => void copy('words', words)}
        >{copyLabel('words', postCopy.copyWords)}</button
      >
      {#if picture !== null}
        <a class="button" href={picture.url} download={picture.file.name}>{postCopy.save}</a>
      {/if}
    </div>
    <div class="pair">
      <button type="button" onclick={() => void copy('link', `https://${told.story.link}`)}
        >{copyLabel('link', postCopy.copyLink)}</button
      >
      <a class="button" href={`https://${told.story.link}`} target="_blank" rel="noopener"
        >{postCopy.link}</a
      >
    </div>
  {/if}
</main>

<style>
  main {
    max-width: 640px;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top, 0px) + 20px) 16px
      calc(env(safe-area-inset-bottom, 0px) + 40px);
  }
  h1 {
    margin: 0 0 14px;
    font-size: 24px;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  input,
  textarea,
  button,
  .button {
    width: 100%;
    border: 1px solid var(--border-2);
    border-radius: 12px;
    background: var(--surface-1);
    color: var(--text-1);
    font: 400 17px/24px var(--font-sans);
  }
  input {
    height: 52px;
    padding: 0 16px;
    appearance: none;
  }
  textarea {
    display: block;
    padding: 12px 14px;
    resize: vertical;
    field-sizing: content;
  }
  button,
  .button {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 48px;
    padding: 8px 14px;
    font-weight: 500;
    text-decoration: none;
    cursor: pointer;
  }
  ul {
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
  }
  .row {
    flex-direction: column;
    align-items: flex-start;
    border: 0;
    border-bottom: 1px solid var(--border-1);
    border-radius: 0;
    background: none;
    text-align: left;
  }
  .quiet {
    margin: 0;
    color: var(--text-2);
    font-size: 15px;
    line-height: 22px;
  }
  p.quiet:not(:empty) {
    margin: 12px 0;
  }
  .picture {
    aspect-ratio: 16 / 9;
    margin: 12px 0;
    border: 1px solid var(--border-1);
    border-radius: 12px;
    overflow: hidden;
    background: #000;
  }
  img {
    display: block;
    width: 100%;
  }
  .switch,
  .pair {
    display: flex;
    gap: 8px;
    margin: 12px 0;
  }
  .switch button[aria-pressed='true'],
  .main {
    border-color: var(--text-1);
    background: var(--text-1);
    color: #000;
  }
  .count {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .count.over {
    color: var(--status-delayed);
  }
  .accounts li {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 12px 0;
  }
  .accounts button {
    flex: 1;
    justify-content: space-between;
    min-width: 0;
  }
  .accounts a {
    padding: 13px 0;
    color: var(--status-closed);
    font-size: 15px;
    line-height: 22px;
  }
  :focus-visible {
    outline: 2px solid var(--status-closed);
    outline-offset: 2px;
  }
  /* The map the picture is taken from: on the page, so it draws, and never seen. */
  :global(.post-stage) {
    position: fixed;
    top: 0;
    left: 0;
    width: 1px;
    height: 1px;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
  }
</style>
