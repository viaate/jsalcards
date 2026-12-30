# The API's address, api.snowlightmap.com

Programs ask the Snowlight API at `https://api.snowlightmap.com/open/v1/...`, and anybody asks about one school by its
name at `https://api.snowlightmap.com/ask?q=...` (docs/ask.md). The API itself is part of the
accounts Worker, `snowlight-api`, whose own address is not one to hand out: a Worker can only have a name under
snowlightmap.com if the domain's name servers are at Cloudflare, and ours are at GoDaddy. So a small free
Cloudflare Pages project, `snowlight-open`, stands in front of it like a door. It is in `open-door/`, and
**Open door** (`.github/workflows/open-door.yml`) puts it up. It works the same whether the API is switched on or off:
while it is off, the four questions of `/open/v1` answer `{"error":"not_found"}`, and `/ask` goes on.

## The one step at GoDaddy

This is done once.

1. On GitHub, open the **Actions** tab, pick **Open door** in the list on the left and open the run at the top. Its
   summary says "add this DNS record at GoDaddy: type CNAME, name api, value ...". Copy only the value, the name that
   ends in `.pages.dev` (most likely `snowlight-open.pages.dev`).
2. Sign in at <https://www.godaddy.com>, open **My Products**, find **snowlightmap.com** and press **DNS**.
3. Press **Add New Record**. **Type**: CNAME. **Name**: `api`. **Value**: what you copied. **TTL**: leave it. Press
   **Save**. Change nothing else.

Add the record only after a green run: without the name attached at Cloudflare first, the address shows an error page
with the number 522.

**How to tell it worked:** wait 15 minutes (it can take an hour), then open <https://api.snowlightmap.com>. One short
line starting `{"api":"Snowlight"` means it works. If it is not there after an hour, run **Open door** again (**Run
workflow**, then the green button): each run asks Cloudflare to look for the record again, and its summary says
"https://api.snowlightmap.com is live." once it is.

**Only if a run says it could not attach the name:** at <https://dash.cloudflare.com>, **Workers & Pages** >
**snowlight-open** > **Custom domains** > **Set up a domain**, type `api.snowlightmap.com` and press **Continue**. If
Cloudflare offers to move the domain or its name servers, do not.

## What goes through

| Asked | Answered by |
|---|---|
| `GET`, `HEAD`, `OPTIONS` on `/open/v1/closings`, `/find`, `/usage`, `/chance` | the Worker: status, headers and body as it gave them |
| Another method on those four | the door: 404 `no_such_path` |
| `GET`, `HEAD`, `OPTIONS` on `/ask` | the Worker, in the same way. If it can't, or breaks: the door, 503 in plain words, with the address of the list of schools. Another method: 405 |
| `GET /` | a file: one line with the link to the page for developers and the address of `/ask` |
| `GET /robots.txt` | a file: crawlers are asked to stay off `/ask`, whose questions have no end; everybody else is let in |
| Everything else, the keys' and the admin's addresses too | a file: 404 `no_such_path`. Anything but `GET` and `HEAD` gets an empty 405 |

- Making keys goes through the site's own pages to the Worker, never through here.
- No cookie passes, in or out. Nothing is logged: a question carries somebody's key.
- `public/_routes.json` names the five addresses. The Functions hand on through `pass.ts`:
  `functions/open/v1/[question].ts` checks its four again, `functions/ask.ts` only the method.

## What Cloudflare says about it

Read in its own pages on Dec 28, 2026.

- **Requests.** Each question at the door is one of the account's 100,000 a day
  ([Pages pricing](https://developers.cloudflare.com/pages/functions/pricing/)). Handing it on through a service binding
  costs no second one ([Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/#service-bindings)),
  though that page says so for the paid plan and is silent on the free one: count two to be safe. The files are free
  and without limit, so a program stuck on a wrong address costs nothing. One stuck on `POST` does: the door has no
  waits of its own.
- **Computing time.** 10 ms for each call of a Function or Worker, not counting the time it waits. The door only copies
  headers.
- **The caller's network.** The Worker slows down refused callers by network, from `CF-Connecting-IP`. A service binding
  is not a trip over the internet, so the header arrives as the door got it. Cloudflare writes it, and refuses a
  request that brings its own ([error 1000](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1000/)).
  A plain `fetch` from the door would have shown one address for everybody.
- **No Worker.** The door cannot be deployed before the Worker exists. If the Worker breaks off or is gone, the door
  answers 503 `try_again`. On `/ask` it says so in words. So it does while the Worker is one from before `/ask`, which
  knows no such address.
- **The day's requests used up.** Pages then serves the files alone, so a question gets the 404 until midnight UTC,
  and `/ask` its file `public/ask.html`, which says to look on the school's own page. To get Cloudflare's error page in
  its place: the project's **Settings** > **Runtime** > **Fail closed**.

## Changing it

Tests: `npx vitest run tests/open-door.test.ts` in `web/`, and `tests/test_open_door_workflow.py` in `pipeline/`. A change to
`open-door/` or its workflow on the live branch deploys it, and the run fails if the door does not reach the Worker. To
take the API away in a hurry, switch the API off, not the door.
