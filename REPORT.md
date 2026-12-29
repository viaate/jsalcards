READY 89bb45c433670086c2639a989ff4342a68afa948 (branch side/try-key, one commit on 49f1348)

# Try it, on /developers/

"Your first call" now starts with a field and a button "Try it". It makes the call in the box from the page
and says in a sentence whether the key works. The command to copy follows it.

## Look at this before you merge: the page's policy had to change
The brief said the policy already allows the API's address. It did not: live and in the code, `connect-src` named
only the accounts API's root (`VITE_API_ROOT`), while the box prints `https://api.snowlightmap.com`. I added that one
origin of our own (`apiSource` in web/tools/developers-page.ts), so the try goes the way a real program's call goes,
through the door. The test that pins the policy names both origins now. The other way, asking `VITE_API_ROOT`, needs no
policy change but is not the call shown. Checked with curl and no key: both addresses answer 401 `no_key` with
`Access-Control-Allow-Origin: *`, and their preflight allows Authorization.

## Decided
- A key shown above to be copied is used as it stands and the field is hidden. After "I saved it" the field is back.
- The result has its own `role="status"` line under the button, not `#said`: that one is in the card "Your keys", and
  keys.ts writes and clears it.
- "It counts as one call." is hidden only for the admin's own key just made. Whose a pasted key is, is not known before.
- A text without a key's form (`snow_` and 32 more) is answered on the page: nothing is sent, no call is used.
  Blanks, line breaks and invisible marks are taken out first, inside the key too.
- `updating`, `no_fresh_data`, `too_many_today`, `try_again` and any unknown error share one sentence: we can't answer,
  so we can't say if the key works, with the server's wait. No answer at all: "check your internet", as a browser does
  not say whose fault it was. The page waits 30 s, because the API holds back repeated refusals up to 20 s.
- The field and the result are emptied when the page is left, also for a page the browser keeps for Back.
- The command's lead now starts "In a terminal:". "What we sent back" is folded; opened, it scrolls down in its own box.

## Checked
- Here: types, lint, format, lint:copy (343), the unit suite (5,657 passed, 13 skipped), the page's build, e2e
  developers.spec.ts (40 of 40, phone and desktop). After the suite I only added one test to copy.test.ts, and ran that.
- The e2e ran here with the installed Chromium and without the other specs' servers; GitHub ran it as it is set up.
- GitHub on this commit: CI green in all its jobs, api and pipeline too; iOS words watch green; Preview skipped, as on every side branch.
- Scripts of the page: 17.0 kB of the 20 kB its test allows (13.4 before).

## Not proven
- No real key was used, so no good answer has come from the live API to this page. The first real try is after the deploy.
- Only Chromium was used: not Safari, not a real phone, no real screen reader.
- The browser or a password manager can offer to save the key, as for any hidden field. The page itself stores nothing.
- "Your keys" shows the call just made only when one comes back to the tab, as before.
- The page has one look, dark, before and after: the pictures for day and night are the same, byte for byte.
- API and pipeline tests were run by GitHub only, not here; no file of theirs changed.

## The way back
Revert the one commit. No data, setting or API code changed.

pictures/: phone 390 x 844, desktop, narrow 320; night and day; 1 before, 2 works, 3 wrong key, 4 break, 5 key just made.
