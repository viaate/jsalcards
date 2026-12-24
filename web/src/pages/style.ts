/**
 * The school pages' one style sheet: the app's own look on plain pages. The numbers are the app's:
 * index.html (the strip, the glyphs), ui/PanelShell.svelte (the sheet, the card, the type),
 * ui/DetailPanel.svelte (the head, a status, the facts, the schools nearby), ui/ChanceSection.svelte
 * (the big number), ui/DistrictPanel.svelte (the counts and the rows), ui/WhyBuild.svelte (the past
 * days' key). 141,000 pages are written and this file is sent once, so all the look is here and the
 * markup (render.ts) has bare elements and classes of one letter:
 *
 *   header            the app's top strip: the wordmark, then the breadcrumb
 *   main > div        the first is the app's sheet (phone) or card (from 45em): head, answers and
 *                     button; each other one a part of the rest. main.o has the one card alone
 *   section           an answer: its box (div), then the sentence on a forecast, last on the card
 *   section.s         a status that comes second, after the chance and the button
 *   p.t .m .j         the kind's chip; the white button to the live map; a state's jumps to its lists
 *   p.c .d .r .e      a status (closed, delayed, remote, early dismissal), a capital on a later day
 *   p.n .w .q         the chance: its number and words; its reason; a quiet line
 *   u.y .z            in a range: "by district", and the comma before it, which has no look
 *   p.k .l            a past winter's key; links to places
 *   li, ul.x          a row, or one with its count at the right: a its name, i small words under it,
 *                     b what is at its right, u a line of its own
 *
 * Bare text in a status, a chance or a row is what stands between its parts (": ", " · "), at no
 * size: the words are whole for a reader, a search and a copy, and the look has no punctuation.
 *
 * No height is kept free for a line that may come later: a page shows no hole (live.ts changes the
 * words in place). The answer that leads, the button and the other answer are ordered by the
 * status's class alone: .s when the chance leads.
 *
 * Type is in rem, so the browser's own text size works, and never in the font shorthand, which
 * would lose the numerals of one width. --title and --line are the title's size and line; --edge,
 * --chip, --lift, --drop and --glow are what Daylight and Snowball change; --card is the card's
 * width; --k is a status's color, and --fill, --ring, --size, --round and --turn its shape.
 */

import { STATUS_COLORS_ON_WHITE, THEMES_CSS } from './theme.ts';

/** A line that tells a status: of the day asked about, and of a later one. */
const NOW = 'p:is(.c,.d,.r,.e)';
const LATER = 'p:is(.C,.D,.R,.E)';
/** A row of a list, and the counts of a place's statuses. */
const ROW = 'main>div>ul>li';
const COUNT = 'section li';
/** The first of a place's counts, told as a headline: most of its schools have it. */
const FIRST = 'section li[class]:first-child';
/** Where a status has its shape: after a headline, before a count or a line, at a row's right. */
const SHAPE = `${NOW} b::after,${LATER} b::after,${FIRST} b::after,${COUNT}[class]:not(:first-child)::before,li>u[class]::before,u>b[class]::before,li>b[class]::after`;
/** Out of sight, for a screen reader: the words the app shows none for. */
const UNSEEN =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
/** What only stands between two parts (bare text). */
const NONE = 'font-size:0;line-height:0';
const SMALL = 'font-size:.8125rem;line-height:1.385';
const BODY = 'font-size:.9375rem;line-height:1.467';
const TITLE =
  'font-size:var(--title);line-height:var(--line);font-weight:600;letter-spacing:-.01em';
/** A status told as a headline: larger than the title, smaller than the chance's number. */
const STATUS =
  'font-size:clamp(1.5rem,7vw,1.75rem);line-height:1.21;font-weight:600;letter-spacing:-.015em';
const RULE = 'margin-top:24px;padding-top:24px;border-top:1px solid var(--border-1)';
/** Dark words on white paper, whatever theme is kept: Daylight's colors, and grays for its lines. */
const PAPER = `--bg:#fff;--surface-1:#fff;--surface-2:#fff;--border-1:#ccc;--border-2:#999;--text-1:#000;--text-2:#444;--text-3:#666;${STATUS_COLORS_ON_WHITE}`;
/** A chevron after a link, said to nobody. */
const MORE = 'content:"\\203A";content:"\\203A"/""';

export const PAGE_CSS = `${THEMES_CSS}
:root{--title:1.5rem;--line:1.21;--edge:1px;--chip:1px;--lift:inset 0 1px 0 rgb(255 255 255/.05);--drop:0 0;--glow:6px;background:var(--bg);-webkit-text-size-adjust:100%}
[data-theme=daylight]{--lift:0 0;--glow:0px}
[data-theme=snowball]{--edge:2.5px;--chip:2.5px;--lift:0 -4px 0 var(--border-2);--drop:4px 4px 0 var(--border-2)}
*,::before,::after{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;color:var(--text-1);font-family:var(--font);${BODY};font-variant-numeric:tabular-nums;overflow-wrap:break-word;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;-webkit-tap-highlight-color:transparent}
body::after{content:"";flex:1;background:var(--surface-1)}
h1,h2,h3,p,ul,ol,dl,dd{margin:0;padding:0;list-style:""}
h1{${TITLE};text-wrap:balance}
h2,h3{font-size:inherit;font-weight:600}
h2{font-size:1.125rem;line-height:1.35}
p{text-wrap:pretty}
b,strong{font-weight:inherit}
i{font-style:normal}
a,u{text-decoration:none}
a{color:inherit;border-radius:4px}
a:focus-visible{outline:1px solid var(--text-2);outline-offset:2px}

header{padding:16px 16px 12px}
header>a{display:inline-block;margin:-14px 0 -6px;padding:14px 0 6px;font-size:1.25rem;line-height:1.4;font-weight:600;letter-spacing:-.025em}
nav{${SMALL};color:var(--text-2)}
ol{display:flex;flex-wrap:wrap}
ol li{display:flex;align-items:baseline;margin:-3px 0 -8px}
ol li:nth-last-child(n+3)::after{${MORE};margin:0 7px}
ol a{padding:13px 0}
[aria-current],section h2{${UNSEEN}}

main{position:relative;padding:28px 16px 24px;background:var(--surface-1);border-top:var(--edge) solid var(--border-2);border-radius:24px 24px 0 0;box-shadow:var(--lift)}
main::before{content:"";position:absolute;top:8px;left:calc(50% - 18px);width:36px;height:5px;border-radius:3px;background:var(--text-3);opacity:.72}
main>div+div{${RULE}}
main>div:first-child{display:flex;flex-direction:column}
.t{align-self:flex-start;margin-bottom:8px;padding:3px 10px;${SMALL};font-weight:600;background:var(--surface-2);border:var(--chip) solid var(--border-2);border-radius:99px}
h1+p{margin-top:4px;color:var(--text-2)}
h1+p a,dd a{display:inline-block;position:relative}
h1+p a::before,dd a::before{content:"";position:absolute;inset:-11px -8px}
.m a{display:flex;align-items:center;justify-content:center;min-height:48px;padding:12px;font-size:.875rem;line-height:1.43;font-weight:600;text-align:center;text-wrap:balance;overflow-wrap:anywhere;background:var(--text-1);color:var(--bg);border-radius:24px}
.m a:focus-visible{outline:2px solid var(--text-1)}
.j{order:5;margin-top:24px;display:flex;flex-wrap:wrap;gap:8px;${NONE}}
.j a{padding:11px 16px;${SMALL};font-weight:600;background:var(--surface-2);border:var(--chip) solid var(--border-2);border-radius:99px}

section{display:contents}
section>div{order:1;display:flex;flex-direction:column;${RULE};${NONE}}
.m{order:2;margin-top:24px}
.s>div,.m+section>div{order:3}
.s+.m+section>div{order:1}
section>p{order:4}
section p{margin-top:8px;${SMALL};color:var(--text-2)}
section ul+p,section>p{margin-top:16px}
section .q{margin:0;${BODY};text-wrap:balance}
section p+.q{margin-top:16px}
section:not(.s):first-of-type .q:first-child,.s~section .q:first-child{font-size:1.25rem;line-height:1.3;font-weight:600;color:var(--text-1)}

.c,.C{--k:var(--status-closed);--fill:var(--k)}
.d,.D{--k:var(--status-delayed);--fill:none;--ring:inset 0 0 0 1.5px var(--k)}
.r,.R{--k:var(--status-remote);--fill:var(--k);--size:.4375rem;--round:1px;--turn:45deg}
.e,.E{--k:var(--status-early-dismissal);--fill:linear-gradient(90deg,var(--k) 50%,#0000 50%);--ring:inset 0 0 0 1.5px var(--k)}
${SHAPE}{content:"";forced-color-adjust:none;position:absolute;width:var(--size,.5rem);height:var(--size,.5rem);border-radius:var(--round,50%);background:var(--fill);box-shadow:var(--ring,0 0),0 0 var(--glow) color-mix(in srgb,var(--k) 50%,#0000);transform:rotate(var(--turn,0deg))}
${NOW} b,${LATER} b,${FIRST} b{padding-right:1.25rem}
${NOW} b::after,${LATER} b::after,${FIRST} b::after{display:inline-block;position:static;margin:0 -1rem 0 .5rem;vertical-align:.12em;width:calc(var(--size,.5rem) + .125rem);height:calc(var(--size,.5rem) + .125rem)}
${LATER} b::after{width:.6875rem;height:.6875rem;margin:0 -1.125rem 0 .4375rem;vertical-align:.06em;border:1px dashed var(--text-2);border-radius:50%;box-shadow:none;transform:none;background:var(--mark) 50%/.25rem .25rem no-repeat}
.C{--mark:radial-gradient(var(--k) .11rem,#0000 .14rem)}
.D{--mark:radial-gradient(#0000 .05rem,var(--k) .075rem .11rem,#0000 .14rem)}
.R{--mark:conic-gradient(from 45deg,var(--k) 0 0)}
.E{--mark:linear-gradient(90deg,var(--k) 50%,#0000 50%)}
section ${NOW},section ${LATER}{margin:0;${NONE};color:var(--text-1)}
section p+${NOW},section p+${LATER}{margin-top:16px}
section p>:is(b,u,i){display:block}
section p>b{${STATUS};text-wrap:balance}
section p>u{${BODY}}
section p>i{${BODY};color:var(--text-2)}

section .n{display:contents;${NONE}}
.n strong{--num:min(3.75rem,19vw);order:1;color:var(--text-1);margin:0 0 8px -3px;font-size:var(--num);line-height:1;font-weight:600;letter-spacing:-.04em}
.n strong i{position:relative;top:6px;vertical-align:top;margin-left:2px;font-size:var(--title);line-height:var(--line);letter-spacing:0;color:var(--text-2)}
.n u{font-size:0}
.n u::before{content:"\\2013";content:"\\2013"/"";margin:0 .05em;font-size:var(--num)}
.n .y{margin-left:8px;${BODY};font-weight:400;letter-spacing:0;color:var(--text-2);white-space:nowrap}
.n :is(.y,.z)::before{content:none}
.n b{order:2;color:var(--text-1);font-size:clamp(1.25rem,5.4vw,1.5rem)}
.n>i{order:3;margin-top:4px;color:var(--text-1)}
.n~.w{order:4;${BODY};color:var(--text-1)}
.n strong~i{order:5}
.n~p{order:6}
section:not(.s)~section .n strong{--num:2.25rem;margin:0 0 4px -1px}
section:not(.s)~section .n strong i{top:3px;font-size:1rem;line-height:1.3}
section:not(.s)~section .n b{font-size:1.0625rem;line-height:1.4}

${COUNT}{position:relative;text-wrap:balance;display:grid;grid-template-columns:minmax(min-content,1fr) auto;column-gap:16px;${NONE}}
${COUNT}+li{margin-top:12px}
${FIRST}{display:block}
section li:first-child+li{margin-top:16px}
${FIRST} :is(b,u,i){display:block}
${FIRST} i{margin-top:4px;font-size:1.125rem;line-height:1.35;font-weight:600;color:var(--text-1)}
${FIRST} b{${STATUS}}
${FIRST} u{${BODY};color:var(--text-1)}
${COUNT}[class]:not(:first-child){padding-left:1rem}
${COUNT}::before{top:.4375rem;left:0}
${COUNT}:not([class]){display:block;${BODY};color:var(--text-2)}
${COUNT} b{grid-area:1/1;${BODY}}
${COUNT} u{grid-area:2/1;${SMALL};color:var(--text-2)}
${COUNT} i{grid-area:1/2;${BODY};color:var(--text-2)}

h3{margin-top:16px}
h3~p{margin-top:2px;font-size:.875rem;line-height:1.43;color:var(--text-2)}
h3~p b{font-weight:600;color:var(--text-1)}
h3~.k{margin:6px 0;${NONE}}
.k b{display:inline-block;margin-right:14px;${SMALL};font-weight:400;color:var(--text-2)}
.k b::before{content:"";forced-color-adjust:none;display:inline-block;width:.625rem;height:.625rem;margin-right:6px;border-radius:3px;box-shadow:inset 0 0 0 1.5px var(--k,var(--text-3));background:var(--k)}
dl{display:grid;grid-template-columns:minmax(4rem,max-content) minmax(0,1fr);gap:16px;margin-top:16px}
dt{color:var(--text-2)}
dd:has(i){${NONE}}
dd:has(i) a{${BODY}}
dd i{display:block;margin-top:2px;${SMALL};color:var(--text-2)}
dd a::after{${MORE};margin-left:6px;color:var(--text-2)}
main>div>ul+.m{margin-top:16px}

main>div>ul{margin:0 -8px -8px}
main>div>ul:first-child{margin-top:-8px}
main>div>h2+ul{margin-top:8px}
${ROW}{position:relative;display:grid;grid-template-columns:minmax(8rem,1fr) fit-content(min(12.5rem,58%));grid-template-rows:auto 1fr;column-gap:16px;align-content:start;align-items:start;padding:8px;${NONE};border-radius:8px;content-visibility:auto;contain-intrinsic-size:auto 56px}
main li>a{grid-area:1/1;${BODY}}
main li>a::after{content:"";position:absolute;z-index:1;inset:0;border-radius:8px}
main li>a:focus-visible{outline:0}
main li>a:focus-visible::after{outline:1px solid var(--text-2);outline-offset:-1px}
li i{display:block;${SMALL};color:var(--text-2)}
li>a~i{grid-area:2/1}
li>a~b{position:relative;grid-area:1/2/span 2;${BODY};text-align:right;font-weight:600}
li>a~b[class]{padding-right:1rem;font-weight:400}
li>b::after{top:.4375rem;right:0}
li>b>i{font-weight:400}
li>b:not([class])>i{text-wrap:balance}
li>a~u{position:relative;grid-column:1/-1;margin-top:2px;${SMALL};color:var(--text-2)}
li>u[class]{padding-left:1rem}
li>u[class]::before{top:.3125rem;left:0}
u>b[class]{position:relative;color:var(--text-1);margin-left:.25rem;display:inline-block;padding-left:.875rem}
u>b[class]::before{top:.3125rem;left:0}
li:has(>a~b:not([class])):not(:has(>b>i)){grid-template-columns:4rem minmax(0,1fr)}
li:has(>a~b:not([class])):not(:has(>b>i))>:is(a,i){grid-column:2}
li>a~b:not([class],:has(i)){grid-column:1;text-align:left;font-weight:400;color:var(--text-2)}
main>div>.x>li{grid-template-columns:minmax(0,1fr) auto}
.x>li>a{padding:3px 0}
.x>li>a~i{grid-area:1/2;padding-top:5px;white-space:nowrap}
.l{margin:8px -8px -8px;${NONE}}
.l a{display:inline-block;width:50%;padding:11px 8px;vertical-align:top;${BODY};border-radius:8px}

.o p:not(.m){margin-top:12px;color:var(--text-2)}
.o p:not(.m) a{color:var(--text-1);text-decoration:underline 1px var(--text-3);text-underline-offset:3px}
.o ul{margin-top:12px}
footer{padding:0 16px 16px;${SMALL};color:var(--text-2);background:var(--surface-1)}
footer::before{content:"";display:block;margin-bottom:16px;border-top:1px solid var(--border-1)}
footer p+p{margin-top:4px}
footer a{display:inline-block;padding:13px 0}

@media(hover:hover){a:hover{color:var(--text-1)}
${ROW}:hover,.l a:hover{background:var(--surface-2)}
:is(h1+p,dd,footer) a:hover{text-decoration:underline 1px var(--text-2);text-underline-offset:3px}
.j a:hover{border-color:var(--text-3)}
.m a:hover{color:var(--bg);background:color-mix(in srgb,var(--text-1) 88%,var(--bg))}}

@media(max-width:44.99em){${ROW}{padding:12px 8px;contain-intrinsic-size:auto 66px}
${ROW}+li::before{content:"";position:absolute;top:0;left:8px;right:8px;border-top:1px solid var(--border-1)}}
@media(max-width:22em){${ROW},${COUNT}{grid-template-columns:minmax(0,1fr)}
${COUNT} i{grid-area:auto}
li>a~b:is([class],:has(i)){grid-area:auto;text-align:left}
li>a~b[class]{padding:0 0 0 1rem}
li>b[class]::after{left:0;right:auto}
li>b>i{display:inline}}
@media(max-width:14em){main>div>.x>li{grid-template-columns:1fr}
.x>li>a~i{grid-area:auto;padding:0}}

@media(min-width:45em){
:root{--title:1.25rem;--line:1.3;--card:320px}
body{display:block}
body::after,main::before{content:none}
header{display:flex;align-items:center;gap:26px;min-height:80px;padding:22px 20px 18px}
header>a{font-size:1.0625rem}
ol li{margin:0}
main{display:flow-root;max-width:1440px;padding:0 20px;background:none;border:0;border-radius:0;box-shadow:none}
main>div,main>div+div{margin:0 0 16px calc(var(--card) + 16px);padding:20px;background:var(--surface-1);border:var(--edge) solid var(--border-2);border-radius:18px;box-shadow:var(--drop),inset 0 1px 0 rgb(255 255 255/.04)}
main>div:first-child{float:left;width:var(--card);margin:0}
.t{margin-bottom:4px;padding:0;font-weight:400;color:var(--text-2);background:none;border:0}
h1+p{margin:0}
.n b{font-size:var(--title)}
h3~p{break-inside:avoid}
h2+h3{margin:0}
h2:has(+h3){column-span:all;margin-bottom:16px}
h3{break-after:avoid}
main>div>ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr));align-items:start;column-gap:16px}
main.o>div:first-child{float:none;width:auto}
main.o>div:not(:has(ul)){max-width:var(--card)}
.o .m{align-self:start}
.o .m a{padding:8px 20px}
footer{background:none;padding:8px 20px 16px}
footer::before{content:none}
}
@media(min-width:45em) and (min-height:40em){main:not(.o)>div:first-child{position:sticky;top:20px;max-height:calc(100vh - 40px);overflow:auto}
main>div:first-child>*,section>*{flex-shrink:0}}
@media(min-width:56em){:root{--card:368px}}
@media(min-width:64em){:root{--card:420px}}
@media(min-width:68em){main>div:has(>h3){columns:2;column-gap:32px}
dl{grid-template-columns:repeat(2,minmax(4rem,max-content) minmax(0,1fr))}
.l a{width:25%}}
@media(min-width:80em){:root{--card:460px}}

[data-theme=snowball] header>a{font-weight:700;letter-spacing:0}
[data-theme=snowball] main{border-radius:28px 28px 0 0}
@media(min-width:45em){[data-theme=snowball] main>div{border-radius:22px}}
@media(prefers-reduced-motion:no-preference){a,li{transition:.12s linear;transition-property:color,background-color,border-color}}
@media(forced-colors:active){.m a{border:1px solid}b,li,u{--text-2:CanvasText;--text-3:CanvasText}.c,.C,.d,.D,.r,.R,.e,.E{--k:CanvasText}}
@media print{:root,:root[data-theme]{color-scheme:light;${PAPER};--lift:0 0;--drop:0 0;--glow:0px;background:none}
.m a{background:none;color:var(--text-1);border:1px solid}
${SHAPE},.k b::before{print-color-adjust:exact}
main::before,.j{display:none}
main>div:first-child{float:none;width:auto;max-height:none;margin:0 0 16px;position:static;overflow:visible}
main>div+div{margin-left:0}}
`;
