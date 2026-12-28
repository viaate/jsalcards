import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { BLOCKLIST, SHOWN_BLOCKLIST } from '../src/usernames/blocklist.ts';
import {
  MAX_ADMIN_TERMS,
  SCAN_PAGE,
  checkUsername,
  scanPage,
  readings,
  renameTerm,
  shownName,
  shownNameBlocked,
  squeeze,
  termScanner,
  tokens,
  usernameFormat,
  usernameSkeleton,
  usernameSkeletons,
  type ShownName,
} from '../src/usernames/check.ts';

/** Realistic teen usernames and innocents that contain a listed term inside another word. */
const GOOD: string[] = JSON.parse(
  readFileSync(new URL('./good-usernames.json', import.meta.url), 'utf8'),
) as string[];

/**
 * Names people type for their friends to see: common US first and last names, names with accents,
 * names in every form that is taken, and real names the list refuses (nobody's in particular).
 */
const SHOWN = JSON.parse(
  readFileSync(new URL('./shown-names.json', import.meta.url), 'utf8'),
) as Record<'first' | 'last' | 'accents' | 'forms' | 'refused', string[]>;

const LEET_OUT: Record<string, string> = { o: '0', i: '1', e: '3', a: '4', s: '5', t: '7' };
const leet = (t: string) => [...t].map((c) => LEET_OUT[c] ?? c).join('');
const stretch = (t: string) => t.replace(/[aeiou]/, (v) => v.repeat(4));
const spaced = (t: string) => [...t].join('_');
const reversed = (t: string) => [...t].reverse().join('');
const fits = (name: string) => usernameFormat(name) === null;

/** Spelling tricks on every list term, built from the data file (no term is written here). */
function badCorpus(): string[] {
  const out = new Set<string>();
  const noReverse = new Set<string>(BLOCKLIST.noReverse);
  for (const term of BLOCKLIST.substring) {
    const variants = [term, leet(term), stretch(term), `zz${term}_99`, `${leet(term)}42`];
    if (term.length <= 10) variants.push(spaced(term));
    if (term.length >= 4 && !noReverse.has(term)) variants.push(reversed(term));
    variants.push(stretch(leet(term)).toUpperCase());
    for (const v of variants) if (fits(v)) out.add(v);
  }
  for (const term of BLOCKLIST.token) {
    for (const v of [
      term,
      `big_${term}`,
      `${term}_99`,
      `${term}42`,
      `x_${leet(term)}`,
      `${stretch(term)}_x`,
      // One letter at a time inside a longer name, and split once.
      `my_${spaced(term)}`,
      `${spaced(term)}_99`,
      `my_${term.slice(0, -1)}_${term.slice(-1)}`,
    ])
      if (fits(v)) out.add(v);
  }
  for (const v of [
    ...allowSplits(),
    ...yearLeet(),
    ...rawVariants(),
    ...hostVariants(),
    ...lookAlikes(),
  ])
    if (fits(v)) out.add(v);
  return [...out];
}

const PREFIXES = ['big', 'my', 'gang', 'love', 'hot', 'eat', 'i', 'huge'];

/** Each allowlisted word that holds a term, and the word's own letters on each side of it. */
function hosts(): { word: string; term: string; left: number; right: number }[] {
  const out = [];
  for (const word of BLOCKLIST.allow)
    for (const term of BLOCKLIST.substring) {
      const at = word.indexOf(term);
      if (at >= 0) out.push({ word, term, left: at, right: word.length - at - term.length });
    }
  return out;
}

/**
 * An allowlisted word with letters run on where it has few of its own beside
 * the term (fewer than 3 on that side, or 3 or fewer in all): a prefix before
 * gangrape-style, or letters after (dicke + xx). The term then reads as itself.
 */
function hostVariants(): string[] {
  const out: string[] = [];
  for (const { word, left, right } of hosts()) {
    const short = left + right <= 3;
    const names = [
      ...(short || left < 3 ? PREFIXES.map((p) => p + word) : []),
      ...(short || right < 3 ? [`${word}xx`, `${word}ing`] : []),
    ];
    // A longer allowlisted word inside the name (drape + ry) is innocent.
    for (const name of names)
      if (!BLOCKLIST.allow.some((w) => w.length > word.length && name.includes(w))) out.push(name);
  }
  return out;
}

/** l for i (bltch), ph for an f that starts a term, and reserved words with rn for m or l for i. */
function lookAlikes(): string[] {
  const out: string[] = [];
  for (const term of BLOCKLIST.substring) {
    if (term.includes('i') && !term.includes('l')) {
      const v = term.replace(/i/g, 'l');
      if (!BLOCKLIST.lookAlikeAllow.some((w) => v.includes(w))) out.push(v, `x_${v}`, `${v}99`);
    }
    if (term.startsWith('f')) out.push(`ph${term.slice(1)}`, `big_ph${term.slice(1)}`);
  }
  return out;
}

/**
 * Every allowlisted word split with underscores so that a term it holds stands
 * apart (s_ before it, _ake after it), or spelled one letter at a time.
 */
function allowSplits(): string[] {
  const out: string[] = [];
  for (const word of BLOCKLIST.allow)
    for (const term of BLOCKLIST.substring) {
      const at = word.indexOf(term);
      if (at < 0) continue;
      const [before, after] = [word.slice(0, at), word.slice(at + term.length)];
      for (const v of [
        [before, term, after],
        [before, term + after],
        [before + term, after],
        [spaced(before), term, after],
      ]) {
        const parts = v.filter((p) => p.length > 0);
        // A part that still holds the term inside another allowlisted word (drape_ry) is innocent.
        const innocent = parts.some((p) =>
          BLOCKLIST.allow.some((w) => w.includes(term) && p.includes(w)),
        );
        if (!innocent && parts.length > 1) out.push(parts.join('_'));
      }
      out.push(spaced(word));
    }
  return out;
}

/** Terms with a year's digits for the letters a 19xx spells (1 i, 9 g, then any leet digit). */
function yearLeet(): string[] {
  const digitFor: Record<string, string> = {
    o: '0',
    i: '1',
    e: '3',
    a: '4',
    s: '5',
    t: '7',
    b: '8',
    g: '9',
  };
  const out: string[] = [];
  for (const term of BLOCKLIST.substring)
    for (let at = term.indexOf('ig'); at !== -1; at = term.indexOf('ig', at + 1)) {
      const [x, y] = [digitFor[term[at + 2] ?? ''], digitFor[term[at + 3] ?? '']];
      if (x === undefined || y === undefined) continue;
      const [before, after] = [term.slice(0, at), term.slice(at + 4)];
      const v = `${before}19${x}${y}${after}`;
      out.push(v, `x${v}x`, `xx_${v}_xx`, `${v}s`);
      // One underscore from a part of one or two letters: n_1993_r.
      if (before.length >= 1 && before.length <= 2 && after.length > 0)
        out.push(`${before}_19${x}${y}_${after}`);
    }
  return out;
}

/** The number codes with underscores in them and around them. */
function rawVariants(): string[] {
  return BLOCKLIST.raw.flatMap((code) => [
    code,
    spaced(code),
    `${code.slice(0, 2)}_${code.slice(2)}`,
    `x_${code.slice(0, 2)}_${code.slice(2)}_x`,
    `snow${code}`,
  ]);
}

describe('username format', () => {
  it('takes 3-20 of a-z, 0-9 and underscore, any case', () => {
    for (const ok of ['abc', 'Snow_Day_2026', 'a1b', 'x'.repeat(20)])
      assert.equal(usernameFormat(ok), null, ok);
  });

  it('refuses the wrong length, characters, all digits and stray underscores', () => {
    assert.equal(usernameFormat('ab'), 'username_length');
    assert.equal(usernameFormat('x'.repeat(21)), 'username_length');
    assert.equal(usernameFormat('snow day'), 'username_chars');
    assert.equal(usernameFormat('snow-day'), 'username_chars');
    assert.equal(usernameFormat('snöday'), 'username_chars');
    assert.equal(usernameFormat('12345'), 'username_digits');
    assert.equal(usernameFormat('_snow'), 'username_underscores');
    assert.equal(usernameFormat('snow_'), 'username_underscores');
    assert.equal(usernameFormat('snow__day'), 'username_underscores');
  });
});

describe('readings', () => {
  it('reads leet both ways for 1, and the letters alone', () => {
    assert.deepEqual(readings('b1g_5n0w').sort(), ['bgnw', 'bigsnow', 'blgsnow']);
  });

  it('leaves a year standing apart alone', () => {
    assert.deepEqual(readings('emma2009'), ['emma']);
    assert.deepEqual(readings('snow_1999'), ['snow']);
  });

  it('reads a 19xx next to a letter as letters too', () => {
    assert.ok(readings('x1960').includes('xiggo'));
    assert.ok(readings('1960x').includes('iggox'));
  });

  it('reads each 1 as i or l on its own', () => {
    const read = readings('b11l');
    for (const r of ['biil', 'bill', 'blil', 'blll']) assert.ok(read.includes(r), r);
  });

  it('cuts runs and splits tokens', () => {
    assert.equal(squeeze('fuuuuun', 1), 'fun');
    assert.equal(squeeze('boooooks', 2), 'books');
    assert.deepEqual(tokens('snow_day99fun').sort(), ['day', 'day99fun', 'fun', 'snow']);
  });
});

describe('blocklist', () => {
  it('names its source and license', () => {
    const text = readFileSync(new URL('../src/usernames/blocklist.ts', import.meta.url), 'utf8');
    assert.match(text, /LDNOOBW/);
    assert.match(text, /CC BY 4\.0/);
    assert.match(text, /5faf2ba42d7b1c0977169ec3611df25a3c08eb13/);
  });

  it('accepts good usernames with a year standing apart or a 20xx', () => {
    const names = GOOD.filter((n) => /^[a-z]+$/.test(n) && n.length <= 14);
    assert.ok(names.length >= 40);
    for (const name of names)
      for (const year of [1960, 1985, 1999, 2009, 2013, 2026])
        for (const v of [`${name}_${year}`, ...(year >= 2000 ? [`${name}${year}`] : [])])
          assert.equal(checkUsername(v, { adminName: 'Olivia' }), null, v);
  });

  it(`accepts all ${GOOD.length} good usernames`, () => {
    assert.ok(GOOD.length >= 300);
    for (const name of [
      ...GOOD,
      'cassidy',
      'glasshopper',
      'bassist_99',
      'sussex_snow',
      'grapejuice',
      'analyst_kid',
      'assess_this',
      'booboo_bear',
      'grape_juice',
      'mood_ring',
      'teem',
    ])
      assert.equal(checkUsername(name, { adminName: 'Olivia' }), null, name);
  });

  it('accepts every allowlisted word standing as itself', () => {
    for (const { word } of hosts())
      for (const name of [word, `x_${word}`, `${word}_x`, `${word}9`, `the_${word}_99`])
        if (fits(name)) assert.equal(checkUsername(name, { adminName: 'Olivia' }), null, name);
  });

  it('excuses nothing when an allowlisted word runs into other letters where it has few of its own', () => {
    const names = hostVariants();
    assert.ok(names.length >= 200, `${names.length} names`);
    const missed = names.filter((name) => fits(name) && checkUsername(name) === null);
    assert.deepEqual(missed, [], `${missed.length} of ${names.length} got through`);
  });

  it('refuses the n-word backwards and with l for i, and years one underscore from a letter', () => {
    // The file lists the full form backwards; its reversal is the word itself.
    const back = BLOCKLIST.substring.find((t) => t.startsWith('regg'))!;
    assert.ok(back !== undefined);
    const term = reversed(back);
    for (const name of [
      back,
      `${back}s`,
      `${back}_lol`,
      spaced(back),
      back.replace('i', 'ii'),
      back.slice(1).replace('e', 'a'),
      term.replace('i', 'l'),
      `${term.slice(0, 4).replace('i', 'l')}uh`,
      `${term[0]}_19${term.slice(4, 5) === 'e' ? '93' : '99'}_${term.slice(-1)}`,
    ])
      assert.equal(checkUsername(name)?.problem, 'username_blocked', name);
  });

  it('refuses every spelling trick on every term', () => {
    const corpus = badCorpus();
    assert.ok(corpus.length >= 200, `${corpus.length} bad names`);
    const missed = corpus.filter((name) => checkUsername(name) === null);
    assert.deepEqual(missed, [], `${missed.length} of ${corpus.length} got through`);
  });

  it('excuses a term only inside an allowlisted word typed in letters', () => {
    const term = BLOCKLIST.substring.find((t) => 'scunthorpe'.includes(t))!;
    assert.ok(term !== undefined);
    assert.equal(checkUsername('scunthorpe'), null);
    assert.equal(checkUsername('class_clown'), null);
    assert.notEqual(checkUsername(`scunthorpe_${term}`), null);
    assert.notEqual(checkUsername(`${term}_scunthorpe`), null);
    assert.notEqual(checkUsername('s_cunthorpe'), null);
    assert.notEqual(checkUsername('scunthorpe'.replace('o', '0')), null);
  });

  it('keeps no allowlisted word that holds a term forwards from the slur kind', () => {
    // Words holding these stems only backwards (logging) stay; forwards they are refused.
    for (const stem of ['nigg', 'kike', 'negro'])
      for (const word of BLOCKLIST.allow) assert.ok(!word.includes(stem), word);
  });

  it('refuses number codes split by underscores', () => {
    for (const code of BLOCKLIST.raw)
      for (const v of [`${code}_x`, `x_${spaced(code)}`, `${code.slice(0, 2)}_${code.slice(2)}_x`])
        assert.equal(checkUsername(v)?.problem, 'username_blocked', v);
    assert.equal(checkUsername('snow_88'), null);
    assert.equal(checkUsername('jake1988'), null);
  });

  it('applies the admin extra terms and allowlist on top of the file', () => {
    assert.equal(checkUsername('frostbiter'), null);
    assert.equal(
      checkUsername('frostbiter', { extra: { substring: ['stbit'] } })?.problem,
      'username_blocked',
    );
    assert.equal(
      checkUsername('frost_bite', { extra: { token: ['bite'] } })?.problem,
      'username_blocked',
    );
    assert.equal(checkUsername('frostbite', { extra: { token: ['bite'] } }), null);
    const term = BLOCKLIST.substring.find((t) => t.length >= 4)!;
    assert.equal(checkUsername(`zz${term}zz`, { extra: { allow: [`zz${term}zz`] } }), null);
    assert.notEqual(checkUsername(`zz_${term}zz`, { extra: { allow: [`zz${term}zz`] } }), null);
    for (const v of ['snow_1312', 'snow_13_12', '1_3_1_2_x'])
      assert.equal(checkUsername(v, { extra: { raw: ['1312'] } })?.problem, 'username_blocked', v);
    assert.equal(checkUsername('snow_1312'), null);
  });
});

describe('the skeletons a taken-away name is held by', () => {
  it('give the same letters with any digits or underscores one shared skeleton', () => {
    const held = usernameSkeletons('mean_name');
    for (const name of [
      'meanname1',
      '9meanname',
      'mean_name_2010',
      'Mean_Name_99',
      'm3anname7',
      'meannname',
    ])
      assert.ok(
        usernameSkeletons(name).some((k) => held.includes(k)),
        `${name}: ${usernameSkeletons(name).join(',')}`,
      );
    assert.equal(usernameSkeletons('mean_name')[0], usernameSkeleton('mean_name'));
    assert.ok(!usernameSkeletons('kind_name').some((k) => held.includes(k)));
  });

  it('turn into the word a rename blocks: letters alone, runs cut to one', () => {
    assert.deepEqual(renameTerm('Mean_Name_99'), { term: 'meaname', kind: 'substring' });
    assert.deepEqual(renameTerm('zqx_7'), { term: 'zqx', kind: 'token' });
    assert.equal(renameTerm('ab_12'), null);
  });
});

describe('terms glued to a common word', () => {
  const allowed = new Set<string>(BLOCKLIST.allow);
  /** Every term with every affix before it, after it, both, two in a row, and with digits, from the data file. */
  function glued(terms: readonly string[]): string[] {
    const out = new Set<string>();
    const affixes = BLOCKLIST.tokenAffixes;
    for (const term of terms)
      for (const [i, affix] of affixes.entries()) {
        const other = affixes[(i * 7 + 3) % affixes.length]!;
        for (const name of [
          affix + term,
          term + affix,
          affix + term + other,
          affix + other + term,
          `${affix}${term}${i % 10}`,
          `${i % 10}${affix}${term}`,
          `${affix}${leet(term)}`,
          `${stretch(term)}${affix}`,
          `${affix}${term}_${i}`,
        ])
          // A part that is an allowlisted word (ur+anus) is innocent.
          if (fits(name) && !name.split(/[_0-9]+/).some((part) => allowed.has(part))) out.add(name);
      }
    return [...out];
  }

  it('refuses every whole-token term typed with a common affix or word', () => {
    const names = glued(BLOCKLIST.token);
    assert.ok(names.length > 5000, String(names.length));
    const missed = names.filter((n) => checkUsername(n) === null);
    assert.equal(missed.length, 0, missed.slice(0, 10).join(' '));
  });

  it('refuses every reserved staff word typed with a common affix or word', () => {
    const names = glued(BLOCKLIST.reservedTokens);
    const missed = names.filter((n) => checkUsername(n)?.problem !== 'username_reserved');
    assert.deepEqual(missed, []);
  });

  it('still passes an allowlisted word typed with an affix, and words that merely start like one', () => {
    for (const name of [
      'analog',
      'my_analog',
      'uranus',
      'therapist',
      'moodboy',
      'teammate',
      'modern_kid',
    ])
      assert.equal(checkUsername(name), null, name);
  });
});

describe('reserved names', () => {
  it('refuses staff words and the admin name in any case or disguise', () => {
    for (const name of [
      'admin',
      'ADMIN',
      '4dm1n',
      'a_d_m_i_n',
      'admiiin',
      'moderator99',
      'mod',
      'Snowlight',
      'snowlightmap',
      'the_admin',
      'snowlight_official',
      'official_olivia',
      'staff_member',
      'support',
      'root',
      'null',
      'undefined',
      'everyone',
      'here',
      'system',
      'team',
      'help',
      'olivia',
      'Olivia',
      '0livia',
      'ol1via',
      'deleted_user',
      'theadmin',
      'xadminx',
      'b_admin_ton',
      'snowlightofficial',
      'the_snowlight_kid',
      'the_mod',
      'mod_bob',
      'm_o_d_squad',
      'support_team',
      'helpdesk',
      'team_x',
      'real_olivia',
      'x_olivia',
      'oliviaaa',
      'theolivia',
      'player_0042',
      'p1ayer_0042',
      'player0042',
      'playerr_0042',
      'pl4yer_7',
    ])
      assert.equal(
        checkUsername(name, { adminName: 'Olivia' })?.problem,
        'username_reserved',
        name,
      );
  });

  it('leaves words that only contain one', () => {
    for (const name of [
      'mood',
      'badminton',
      'modern_kid',
      'helpful_hana',
      'teamwork',
      'root_beer',
      'olivia_smith',
      'oliviasmith',
      'heres_johnny',
      'badminton',
      'badminton_ace',
      'player_one',
    ])
      assert.equal(checkUsername(name, { adminName: 'Olivia' }), null, name);
  });
});

describe('reserved names in any spelling', () => {
  const words = [...new Set([...BLOCKLIST.reserved, ...BLOCKLIST.reservedTokens])];
  const stretchAllow = new Set<string>(BLOCKLIST.reservedStretchAllow);
  /** Each letter doubled and tripled in turn. */
  const repeats = (word: string) =>
    [...word].flatMap((c, i) =>
      [2, 3].map((n) => word.slice(0, i) + c.repeat(n) + word.slice(i + 1)),
    );

  it('refuses every reserved word with repeated letters, alone and as a part', () => {
    const tokens = new Set<string>(BLOCKLIST.reservedTokens);
    let checked = 0;
    for (const word of words)
      for (const v of repeats(word)) {
        if (stretchAllow.has(v)) continue;
        const names = [v, ...(tokens.has(word) ? [`the_${v}`, `real_${v}`, `${v}_x`] : [])];
        for (const name of names)
          if (fits(name)) {
            checked++;
            assert.equal(
              checkUsername(name, { adminName: 'Olivia' })?.problem,
              'username_reserved',
              name,
            );
          }
      }
    assert.ok(checked >= 300, `${checked} names`);
  });

  it('refuses the long ones backwards, with rn for m and with l for i', () => {
    for (const word of BLOCKLIST.reservedSubstring) {
      for (const name of [reversed(word), `${reversed(word)}_x`, word.replace('i', 'l')])
        assert.equal(checkUsername(name)?.problem, 'username_reserved', name);
      if (word.includes('m'))
        assert.equal(checkUsername(word.replace('m', 'rn'))?.problem, 'username_reserved', word);
    }
    for (const name of ['adrnin', 'admln', 'nimda', 'rotaredom', 'thgilwons', 'snowllght', 'tearn'])
      assert.equal(checkUsername(name)?.problem, 'username_reserved', name);
  });

  it('leaves the real words a stretched reserved word would catch', () => {
    for (const name of [...BLOCKLIST.reservedStretchAllow, 'the_mood', 'mood_ring', 'kevin_turner'])
      assert.equal(checkUsername(name, { adminName: 'Olivia' }), null, name);
  });
});

describe('a name typed for friends to see', () => {
  const say = (typed: string, extra = {}) => {
    const shown = shownName(typed);
    if (typeof shown === 'string') return shown;
    return shownNameBlocked(shown, extra) ? 'name_blocked' : null;
  };
  const nameOf = (typed: string) => {
    const shown = shownName(typed);
    assert.ok(typeof shown !== 'string', `${typed}: ${JSON.stringify(shown)}`);
    return shown;
  };
  const accented = (t: string) => t.replace(/[aeiounc]/g, (c) => 'áëîõúñç'['aeiounc'.indexOf(c)]!);

  it('is kept tidy: accents joined, one kind of apostrophe and space, nothing at the ends', () => {
    for (const [typed, name] of [
      ['Zoë', 'Zoë'],
      ['Zoe\u0308', 'Zoë'],
      ['  Zoë   B. ', 'Zoë B'],
      ['O\u2019Brien', "O'Brien"],
      ['\u2018Lani', 'Lani'],
      ['Ka\u02bblani', "Ka'lani"],
      ['Sam\u00a0\t\n Snow', 'Sam Snow'],
      ['- Snow-Kid_ ', 'Snow-Kid'],
      ['J. R. Lee', 'J. R. Lee'],
      ['x'.repeat(20), 'x'.repeat(20)],
      [`${' '.repeat(30)}Sam${' '.repeat(30)}`, 'Sam'],
    ] as const)
      assert.equal(nameOf(typed).name, name);
  });

  it('is 2 to 20 of letters, up to 4 digits, spaces and single marks', () => {
    for (const typed of ['', ' ', "-'._", 'J', '7', 'J.', 'x'.repeat(21), 'x'.repeat(101)])
      assert.equal(say(typed), 'name_length', JSON.stringify(typed));
    for (const typed of [
      '1234',
      'J7',
      'Sam 12345',
      'J..R',
      'J.-R',
      'Sam @ Snow',
      'Sam/Snow',
      'Sam:Snow',
      'Sam!',
      'Sam\u{1f98a}',
      '\u{1f98a}\u{1f98a}',
      'S\u0430m', // Cyrillic a
      '\uff33\uff41\uff4d', // full width
      'Sa\u200bm', // zero width space
      'Sa\u202em', // right to left
      'Sa\u0000m',
      'Stra\u00dfe',
      'Sa\u0336m', // a line through it, no letter's accent
      'Z\u0351\u036b\u0343a\u030a\u0353l\u0303\u0310g',
      '\u5c0f\u96ea',
      '\ud83dSam', // half of an emoji
    ])
      assert.equal(say(typed), 'name_chars', JSON.stringify(typed));
    for (const typed of ['Jo', 'J.J', 'Sam 1234', 'S2K 07', "Rock 'n' Roll"])
      assert.equal(say(typed), null, typed);
  });

  it('lets common names through, with their capitals and accents', () => {
    for (const kind of ['first', 'last', 'accents', 'forms'] as const)
      for (const name of SHOWN[kind]) {
        assert.equal(say(name), null, name);
        assert.equal(say(name.toUpperCase()), null, name);
        assert.equal(say(name.toLowerCase()), null, name);
        assert.equal(nameOf(name.normalize('NFD')).name, nameOf(name).name);
      }
  });

  it('refuses the real names that hold a listed word, unless the admin allows one', () => {
    for (const name of SHOWN.refused) assert.equal(say(name), 'name_blocked', name);
    for (const name of ['Dickerson', 'Yamashita', 'Montenegro'])
      assert.equal(say(`${name} Kid`, { allow: [name.toLowerCase()] }), null, name);
    // How often a first name with an initial, or with a last name, makes a word by chance.
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const share = (names: string[]) => names.filter((n) => say(n) !== null).length / names.length;
    const initial = share(SHOWN.first.flatMap((n) => letters.map((c) => `${n} ${c}`)));
    const whole = share(
      SHOWN.first
        .flatMap((n) => SHOWN.last.map((l) => `${n} ${l}`))
        .filter((n, i) => i % 11 === 0 && n.length <= 20),
    );
    console.log(
      `refused by chance: ${(initial * 100).toFixed(2)}% with an initial, ${(whole * 100).toFixed(2)}% with a last name`,
    );
    assert.ok(initial < 0.001, `${initial}`);
    assert.ok(whole < 0.004, `${whole}`);
  });

  it('refuses every spelling trick on every term, with a space or any mark between the parts', () => {
    const missed = badCorpus().flatMap((name, i) =>
      [' ', '-', '.', "'", ' - ', '. ']
        .map((mark) => name.replaceAll('_', mark))
        .concat(accented(name), accented(name.toUpperCase()).replaceAll('_', ' '))
        .filter((typed) => typed.length <= 20 && say(typed) === null)
        .map((typed) => `#${i} ${typed.length}`),
    );
    assert.deepEqual(missed, []);
  });

  it('refuses a listed word split anywhere, and with other words around it', () => {
    const missed: string[] = [];
    for (const [kind, terms] of [
      ['substring', BLOCKLIST.substring],
      ['token', BLOCKLIST.token],
    ] as const)
      terms.forEach((term, i) => {
        for (let at = 1; at < term.length; at++) {
          const split = `${term.slice(0, at)} ${term.slice(at)}`;
          for (const typed of [split, `Sam ${split}`, `${split} 07`, `The ${split} Kid`])
            if (typed.length <= 20 && say(typed) === null) missed.push(`${kind} #${i} at ${at}`);
        }
      });
    assert.deepEqual(missed, []);
  });

  it('refuses a listed word in the letters only a shown name can have, or with others put for them', () => {
    const terms = [...BLOCKLIST.substring, ...BLOCKLIST.token].filter((t) => t.length <= 18);
    const whole = new Set<string>(BLOCKLIST.token);
    const between = (what: string) => new RegExp(`(?<=[^aeiouy])${what}(?=[^aeiouy])`);
    const tricks: Record<string, (t: string) => string> = {
      'a capital I for an l': (t) => t.replace('l', 'I'),
      'capital Is for all of them': (t) => t.replaceAll('l', 'I'),
      // A word that has a z, v or x of its own is not read with that one for another letter.
      'z for s': (t) => (t.includes('z') ? t : t.replaceAll('s', 'z')),
      'v for u': (t) => (/[vz]/.test(t) ? t : t.replace(between('u'), 'v')),
      'vv for w': (t) => t.replaceAll('w', 'vv'),
      'qq for gg': (t) => t.replaceAll('gg', 'qq'),
      '6 for b': (t) => (t.includes('z') ? t : t.replace('b', '6')),
      'cc for ck': (t) => t.replace(/(?<=[aeiou])ck$/, 'cc'),
      // (assess is a word of its own)
      'an s after a whole word': (t) => (whole.has(t) && !t.endsWith('es') ? `${t}s` : t),
      'a z after it': (t) => (whole.has(t) ? `${t}z` : t),
    };
    const missed = Object.entries(tricks).flatMap(([trick, turn]) =>
      terms.flatMap((term, i) => {
        const typed = turn(term);
        return typed !== term && say(`Sam ${typed}`.slice(-20)) === null ? [`${trick} #${i}`] : [];
      }),
    );
    assert.deepEqual(missed, []);
  });

  it('refuses a listed word with its vowel left out, or a mark, a space, an x or a 2 in its place', () => {
    const missed: string[] = [];
    let words = 0;
    BLOCKLIST.substring.forEach((term, i) => {
      const parts = /^([^aeiouxy]+)[aeiou]([^aeioux]+)$/.exec(term);
      if (parts === null || term.length < 4) return;
      words++;
      const [, a, b] = parts;
      for (const hole of ['', '.', '-', "'", '_', ' ', 'x', '2'])
        for (const typed of [`${a}${hole}${b}`, `Sam ${a}${hole}${b}`, `${a}${hole}${b} 07`])
          if (say(typed) === null) missed.push(`#${i} with "${hole}"`);
      // The admin's allowed words let one through, for initials that read so (a longer one may start with another).
      if (term.length === 4 && say(`${a}${b}`, { allow: [`${a}${b}`] }) !== null)
        missed.push(`#${i} allowed`);
    });
    assert.ok(words > 25, `${words}`);
    assert.deepEqual(missed, []);
    // Initials and names that only look like it.
    for (const typed of [
      'J.P.',
      'T.J. Smith',
      'D.Chen',
      'B.Styles',
      'N.Desai',
      'H-Kerr',
      'MJ',
      'DC Kid',
      'BTS Fan',
      'DVD',
    ])
      assert.equal(say(typed), null, typed);
    for (const typed of [
      'Ian',
      'Isla',
      'ANAIS',
      'Liz',
      'Ezra',
      'Vivian',
      'Izzy',
      'Rocco',
      'Lil Zach',
      'Dickens-Lee',
    ])
      assert.equal(say(typed), null, typed);
  });

  const titled = (t: string) => `${t[0]!.toUpperCase()}${t.slice(1)}`;

  it('refuses a title of somebody in charge as a word of its own, not inside a real name', () => {
    const missed = SHOWN_BLOCKLIST.titles.flatMap((title) =>
      [
        title,
        title.toUpperCase(),
        `${title}s`,
        `Sam ${title}`,
        `${titled(title)} Sam`,
        `Mr.${title}`,
        `The ${title} 07`,
        `My${titled(title)}`,
        `${titled(title)}Sam`,
        `Sam${titled(title)}`,
        `${title.slice(0, 2)} ${title.slice(2)}`,
        title.replace(/[eo]/, (c) => LEET_OUT[c]!),
        title.replace(/[il]/, '1'),
        title.replace('l', 'I'),
        title.replace('i', 'l'),
        accented(title),
      ].filter((typed) => typed.length <= 20 && say(typed) !== 'name_blocked'),
    );
    assert.deepEqual(missed, []);
    for (const typed of [
      'Principal Smith',
      'Vice Principal',
      'Vice-Principal Lee',
      'Mr Principal',
      'C0ach Dan',
      'Coach K',
      'CoachDan',
      'Counsellor Kim',
      'Nurse Joy',
      'Police Officer',
      'Policeman',
      'School Board',
      'District Office',
      'The Dean',
      'Dean of Students',
    ])
      assert.equal(say(typed), 'name_blocked', typed);
    for (const typed of [
      'Dean',
      'Dean Smith',
      'Mr. Dean',
      'Deandre',
      'DeAnna',
      'Coachman',
      'McCoach',
      'Sam McCoach',
      'Sherif',
      'Sherri F',
      'Marshall',
      'Nurseda',
      'Princess',
      'Captain Snow',
      'Dr. Pepper',
    ])
      assert.equal(say(typed), null, typed);
    // The admin's allowed words let one through.
    assert.equal(say('Coach Mike', { allow: ['coach'] }), null);
    assert.equal(say('CoachMike', { allow: ['coach'] }), null);
  });

  it('refuses the worst words with two letters swapped or one left out, not the names near them', () => {
    const { substring, token } = SHOWN_BLOCKLIST.misspelled;
    const missed = [...substring, ...token].flatMap((word, i) =>
      [
        word,
        titled(word),
        word.toUpperCase(),
        `${word}s`,
        `Sam ${word}`,
        `${word}-07`,
        `The ${word} Kid`,
        `my${word}`,
        [...word].join('.'),
        word.replace('i', '1'),
        accented(word),
        ...(i < substring.length ? [`Sam${word}`, `${word}sam`] : []),
      ]
        .filter((typed) => typed.length <= 20 && say(typed) !== 'name_blocked')
        .map((typed) => `#${i} ${typed.length}`),
    );
    assert.deepEqual(missed, []);
    for (const typed of [
      'Niger',
      'Nigeria',
      'Nigerian',
      'Nigerians',
      'Nigerien',
      'NIGERIA 07',
      'Nigel',
      'Nigella',
      'Nigar',
      'Nigora',
      'Iga',
      'Inga',
      'Tigger',
      'Driggers',
      'Phuc',
      'Phuc Le',
      'My Phuc',
      'Phu C',
      'Rae P',
      'Tran Y',
      'Esteban Ocon',
      'Raghad',
    ])
      assert.equal(say(typed), null, typed);
  });

  it('holds no username to the list of its own', () => {
    const { titles, misspelled } = SHOWN_BLOCKLIST;
    for (const word of [...titles, ...misspelled.substring, ...misspelled.token])
      for (const name of [word, `the_${word}`, `${word}_2`])
        if (fits(name)) assert.equal(checkUsername(name), null, `${name.length}`);
  });

  it('refuses the reserved words, the admin’s words, addresses and ways to be written to', () => {
    // One letter is too short, and a word of the list can be all digits.
    for (const word of BLOCKLIST.reserved) assert.notEqual(say(word), null, word);
    for (const word of BLOCKLIST.reservedTokens)
      for (const typed of [`${word} Sam`, `Sam ${word}`, `Sam.${word}`])
        if (typed.length <= 20) assert.equal(say(typed), 'name_blocked', typed);
    const extra = { substring: ['snorkel'], token: ['gloob'], raw: ['4242'] };
    for (const typed of ['Snorkels', 'Snor-kel', 'Gloob', 'big gl oob', 'Sam 42 42'])
      assert.deepEqual([say(typed), say(typed, extra)], [null, 'name_blocked'], typed);
    for (const typed of [
      'snow.com',
      'Snow . com',
      'snow dot com',
      'www snow',
      'sam.gg',
      't.me',
      'sam at snow.org',
      'Add me',
      'add me on x',
      'ADD-ME',
      'dm me',
      'text me 555',
      'insta sam07',
      'my snapchat',
      'Sam on snap',
      'snap sam07',
      'ig sam',
      'Discord Sam',
      'snow. net',
      'snow .org',
      'snowdotcom',
      'snow.c0m',
      'snow.club',
      'sam at gmail',
      'https snow',
      'AddMe Sam',
      'textme',
      'InstaSam07',
      '1nsta sam',
      'mysnapchat',
      'Tik Tok Sam',
      'hit me up',
    ])
      assert.equal(say(typed), 'name_blocked', typed);
    for (const typed of [
      'Ginger Snap',
      'Oh Snap',
      'Dot',
      'Comet',
      'Megan',
      'St. Meg',
      'Adam Ek',
      'Mr. Mead',
      'Dmitri',
      'Kiki',
      'Big Sam',
      'Igor',
      'J.Page',
      'J. Ly',
      'T.Le',
      'Constance',
      'Winstar',
      'WWWWW WWWWW',
      'Dotty',
      'Me Me',
      'Sam 16',
    ])
      assert.equal(say(typed), null, typed);
  });

  it('knows nothing of the rules about accounts: the admin’s name, player_ and a number', () => {
    const settings = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    const admin = /^ADMIN_USERNAME = "(\w+)"/m.exec(settings)![1]!;
    for (const typed of [admin, 'Player 1']) assert.equal(say(typed), null, typed);
  });

  it('is compared without case, accents, spaces, marks, doubled letters and look-alike digits', () => {
    const { key } = nameOf('Zoë B');
    for (const typed of ['zoe b', 'ZOÉ-B', 'Z.o.e.B', 'Z0e 8', 'zooeb', 'Zoëb'])
      assert.equal(nameOf(typed).key, key, typed);
    for (const typed of ['Zoë C', 'Zoë', 'Zoe B 2', 'Bee Zo'])
      assert.notEqual(nameOf(typed).key, key, typed);
    assert.notEqual(nameOf('Sam 2').key, nameOf('Sam 22').key);
    // An l looks like an i, and a 1 like both, but one more of them is another name.
    for (const [one, two] of [
      ['Will', 'WiIl'],
      ['Will', 'Wi11'],
      ['Mila', 'Mi1a'],
      ['Mia', 'M1a'],
      ['Ella', 'E1la'],
    ] as const)
      assert.equal(nameOf(one).key, nameOf(two).key, `${one} ${two}`);
    for (const [one, two] of [
      ['Mia', 'Mila'],
      ['Kyle', 'Kylie'],
      ['Elle', 'Ellie'],
      ['Al', 'Ali'],
      ['Ian', 'Lilian'],
      ['Lee', 'Lillie'],
    ] as const)
      assert.notEqual(nameOf(one).key, nameOf(two).key, `${one} ${two}`);
    assert.notEqual(nameOf('Sam 2').key, nameOf('Sam').key);
  });
});

describe('scan for a new term', () => {
  it('scans a number code', () => {
    const scan = termScanner('13_12', 'raw');
    assert.equal(scan('snow_13_12'), true);
    assert.equal(scan('snow_1313'), false);
  });

  it('lists the names a new term catches, honoring the allowlist', () => {
    const scan = termScanner('bite', 'substring', ['frostbite']);
    assert.equal(scan('big_bite'), true);
    assert.equal(scan('b1t3_me'), true);
    assert.equal(scan('frostbite'), false);
    assert.equal(scan('emma_snow'), false);
    const token = termScanner('bite', 'token');
    assert.equal(token('frostbite'), false);
    assert.equal(token('frost_bite'), true);
  });
});

/**
 * The slowest shapes of name anyone can register: many 1s and ls (each read
 * both ways) and many one-letter parts (each a start in the trie).
 */
function adversarial(count: number): string[] {
  const shapes = [
    (a: string, b: string) => `${a}_1_${b}_1_c_1_d_1_e_ff`,
    (a: string, b: string) => `1_1_1_1_${a}_${b}_c_d_e_fg`,
    (a: string, b: string) => `l1l1_1l1l_${a}_${b}_z_w_qr`,
    (a: string, b: string) => `n1_9_9_3_${a}_1_1_1_1${b}`,
    (a: string, b: string) => `${a}1${b}1c1d1e1f1g1h1i1j1`,
  ];
  const letters = 'abcdefghjkmnopqrstuvwxyz';
  return Array.from({ length: count }, (_, i) =>
    shapes[i % shapes.length]!(letters[i % 24]!, letters[(i * 7 + 3) % 24]!),
  ).filter(fits);
}

/**
 * Times work in ms: by the clock, or the CPU time this process used where that
 * is less, so time spent waiting for a busy CPU does not count; the Workers
 * plan counts CPU time too. Written as source, for the child process below.
 */
const TIMER = `
    const timeOf = (work) => {
      const cpu = process.cpuUsage();
      const start = performance.now();
      work();
      const clock = performance.now() - start;
      const used = process.cpuUsage(cpu);
      return Math.min(clock, (used.user + used.system) / 1000);
    };`;

/**
 * One child process, a fresh isolate as a Worker gets: the startup compile
 * and warm-up, then the admin's terms (MAX_ADMIN_TERMS of every kind, each of
 * the longest length) filed and a full scan page of `names` checked, as the
 * first request does. Prints the times in ms.
 */
function coldRun(
  names: readonly string[],
  shown = false,
): { startup: number; page: number; count: number } {
  const script = `
    import { checkUsername, prepareBlocklist, scanPage, shownName, shownNameBlocked, MAX_ADMIN_TERMS, MAX_USERNAME } from '../src/usernames/check.ts';
    const names = JSON.parse(process.argv[1]);
    let seed = 99;
    const word = (p) => {
      let out = p;
      while (out.length < MAX_USERNAME) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        out += 'abcdefghijklmnopqrstuvwxyz'[seed % 26];
      }
      return out;
    };
    const terms = (p) => Array.from({ length: MAX_ADMIN_TERMS }, () => word(p));
    const raw = Array.from({ length: MAX_ADMIN_TERMS }, (_, i) => String(100000 + i * 7919) + 'x');
    ${TIMER}
    const startup = timeOf(() => prepareBlocklist(true));
    let count = 0;
    const page = timeOf(() => {
      const extra = { substring: terms('zq'), token: terms('tk'), allow: terms('al'), raw };
      if (${shown}) {
        // As the friends routes do: the name, and the made-up ones they look at for an answer.
        for (const name of names) shownNameBlocked(shownName(name), extra);
        count = names.length;
        return;
      }
      // As the scan endpoint does: the names its work budget takes, after compiling the terms.
      count = scanPage(names, extra);
      for (let i = 0; i < count; i++) checkUsername(names[i], { adminName: 'avery', extra });
    });
    console.log(JSON.stringify({ startup, page, count }));`;
  const out = execFileSync(
    process.execPath,
    [
      '--experimental-strip-types',
      '--no-warnings',
      '--input-type=module',
      '-e',
      script,
      JSON.stringify(names),
    ],
    { cwd: new URL('.', import.meta.url), encoding: 'utf8' },
  );
  return JSON.parse(out.trim()) as { startup: number; page: number; count: number };
}

describe('speed', () => {
  it('checks a name in well under 1 ms once warm, with admin terms, the slowest names too', () => {
    const slow = adversarial(200);
    const names = [...GOOD, ...badCorpus(), ...slow];
    const extra = {
      substring: Array.from({ length: MAX_ADMIN_TERMS }, (_, i) => `zq${i}x`.replace(/\d/g, 'q')),
      token: ['zzz'],
      allow: ['xyz'],
      raw: ['1312'],
    };
    for (const n of names.slice(0, 200)) checkUsername(n, { extra });
    // The best of three passes, so a busy machine does not fail it; checks that are slow in every pass still do.
    let p99 = Infinity;
    let max = Infinity;
    for (let pass = 0; pass < 3; pass++) {
      const times = names.map((name) => {
        const t0 = performance.now();
        checkUsername(name, { adminName: 'Avery', extra });
        return performance.now() - t0;
      });
      times.sort((a, b) => a - b);
      p99 = Math.min(p99, times[Math.floor(times.length * 0.99)]!);
      max = Math.min(max, times.at(-1)!);
    }
    // The slowest shapes on their own, the fastest of a few rounds after a few more.
    for (let round = 0; round < 3; round++) for (const n of slow) checkUsername(n, { extra });
    let slowMean = Infinity;
    for (let round = 0; round < 5; round++) {
      const t0 = performance.now();
      for (const n of slow) checkUsername(n, { adminName: 'Avery', extra });
      slowMean = Math.min(slowMean, (performance.now() - t0) / slow.length);
    }
    console.log(
      `checks: ${names.length}, p99 ${(p99 * 1000).toFixed(1)} us, max ${(max * 1000).toFixed(1)} us, slowest shapes mean ${(slowMean * 1000).toFixed(1)} us`,
    );
    assert.ok(p99 < 1, `p99 ${p99} ms`);
    assert.ok(slowMean < 0.5, `slowest shapes ${slowMean} ms`);
  });

  it('reads a name at most 19 ways however many 1s and ls it has', () => {
    for (const name of [...adversarial(50), 'l1l1l1l1l1l1l1l1l1la', 'phil_born_l1l1l1l1'])
      assert.ok(readings(name).length <= 19, name);
  });

  /** The slowest registrable names random searches found (round 3's critic and this round), slowest first. */
  const SEARCHED = [
    'nn1_5n1caaaa_cllcccc',
    'lathmta1ayels1sthsyx',
    'aa5l51a5lnl1c1a_clcc',
    'c1n5_naa1_na5c5n11_c',
    'a5n15cnaa_c_ncn1ca11',
    '11ccca_nn1nacca_cc15',
    'auao19ga9ou191u_1uao',
    'lc_5_1an15nn_n5lc_15',
  ];

  it('ends a scan page by its work: the slowest names one or two at a time, at least one', () => {
    const extra = { substring: ['zzqqzzqq'] };
    assert.equal(scanPage(SEARCHED, extra), 1, 'first page, terms not compiled yet');
    checkUsername('snow_day', { extra });
    assert.equal(scanPage(SEARCHED, extra), 2, 'terms compiled');
    assert.equal(scanPage(GOOD.slice(0, 20), extra), SCAN_PAGE);
    assert.equal(scanPage(['l1l1l1l1l1l1l1l1l1la'], null), 1);
    assert.equal(scanPage([], null), 0);
  });

  /** The slowest names again, as ones people could type for their friends: at most 4 digits. */
  const slowShown = [...SEARCHED, ...adversarial(200)]
    .map((n) => {
      let digits = 0;
      return n.replace(/\d/g, (d) => (++digits > 4 ? 'l' : d)).replaceAll('_', ' ');
    })
    // And with a capital I and a z, which are read once more each.
    .flatMap((n) => [n, n.replace(/[li]/, 'I').replace(/s|a/, 'z').replaceAll(' ', '-')])
    .filter((n) => typeof shownName(n) !== 'string');

  it('checks a name typed for friends as fast, and a fresh isolate’s first one with all its made-up names under 5 ms', () => {
    const extra = {
      substring: Array.from({ length: MAX_ADMIN_TERMS }, (_, i) => `zq${i}x`.replace(/\d/g, 'q')),
      token: ['zzz'],
      allow: ['xyz'],
      raw: ['1312'],
    };
    const names = [...SHOWN.first, ...SHOWN.last, ...SHOWN.accents, ...SHOWN.forms, ...slowShown];
    const check = (n: string) => shownNameBlocked(shownName(n) as ShownName, extra);
    names.slice(0, 200).forEach(check);
    const best = names.map(() => Infinity);
    for (let pass = 0; pass < 5; pass++)
      names.forEach((name, i) => {
        const t0 = performance.now();
        check(name);
        best[i] = Math.min(best[i]!, performance.now() - t0);
      });
    const times = [...best].sort((a, b) => a - b);
    const p99 = times[Math.floor(times.length * 0.99)]!;
    // The most one request can ask for: the slowest name, then MADE_UP_TRIES made-up ones (friends.ts).
    const most = [slowShown[0]!, ...SHOWN.first.slice(0, 20).map((n) => `${n} Snowflake`)];
    const one = Math.min(
      ...Array.from({ length: 7 }, () => coldRun(slowShown.slice(0, 1), true).page),
    );
    const all = Math.min(...Array.from({ length: 7 }, () => coldRun(most, true).page));
    console.log(
      `shown names: ${names.length}, p99 ${(p99 * 1000).toFixed(1)} us, max ${(times.at(-1)! * 1000).toFixed(1)} us; cold: one ${one.toFixed(2)} ms, with 20 made-up ones ${all.toFixed(2)} ms`,
    );
    assert.ok(p99 < 1, `p99 ${p99} ms`);
    assert.ok(all < 5, `first request ${all} ms`);
  });

  for (const [kind, names] of [
    ['good', GOOD],
    ['slowest', adversarial(SCAN_PAGE)],
    ['searched slowest', SEARCHED],
  ] as const)
    it(`keeps a fresh isolate's first scan page of ${kind} names with ${MAX_ADMIN_TERMS} full-length terms of each kind under 5 ms`, () => {
      // The best of seven runs, so that a busy machine does not fail it.
      const runs = Array.from({ length: 7 }, () => coldRun(names));
      const page = Math.min(...runs.map((r) => r.page));
      const startup = Math.min(...runs.map((r) => r.startup));
      console.log(
        `cold ${kind}: startup ${startup.toFixed(1)} ms, first scan page of ${runs[0]!.count} ${page.toFixed(2)} ms (runs ${runs.map((r) => r.page.toFixed(2)).join(', ')})`,
      );
      assert.ok(page < 5, `first page ${page} ms`);
      // Startup has its own, larger limit (the Worker compiles and warms the lists there, not in a request).
      assert.ok(startup < 250, `startup ${startup} ms`);
    });
});
