# Access to the Mac: NOT working yet

Result: failed. No session was started on the Mac and nothing was run or changed there.

## What was tried, once each (2026-12-27)

1. `list_environments`: works. One environment of kind `bridge` for the snowlight folder, state `active`.
2. `create_session` on it (permission_mode `auto`, the four read-only commands): refused.
3. `confirm_repository_trust` with the content_digest from that refusal: an answer came back, but it was not counted.
4. `create_session` was not called again, because the answer did not count. No second card was asked for.

## Second round, asked for by the owner (2026-12-27)

- The owner asked for the card again. One card came up without its details and offered only Deny: "Waiting for this request's details. They haven't arrived yet, so it can't be allowed." At that moment the connection that serves the card was being replaced under a new name.
- A new card was sent over the new connection. The owner wrote in the chat that they allow it. The result was again `[elevate_not_confirmed]`, with the same words as below.
- Third round: the owner refreshed and asked for the card once more. Same result, `[elevate_not_confirmed]`, same words. No further card will be sent unless the owner asks.
- Fourth round: the owner said they had signed in again, and asked for the card. Same result, same words. A fresh sign-in did not help either. No official fix for `elevate_not_confirmed` was found in the public docs. Use the chat "Mac mini" for jobs.
- So the owner wants this, and the app does not record the answer. `create_session` was not called again.

## Exact words of the refusals

create_session (the digest is left out here):

> non-retryable (elevated_session_untrusted_device): starting a session on one of its owner's Remote Control computers is allowed only for a session that may reach its owner's other sessions, and this one may not. No session was started. To ask its owner to allow it, call confirm_repository_trust with content_digest [left out]: the owner is then shown a card that only they can answer, in person on a trusted device, and allowing it limits this session to the owner's trusted devices for good, after which a new attempt is accepted. The call to confirm_repository_trust is itself the question to the owner: it shows them a card, so no question in chat is needed first. The owner's yes does not repeat the refused call: what was asked for happens only on a new attempt after it. The rest of this text applies only if the owner does not allow it, or their yes does not take effect. The owner can start it themselves in the Claude app on a trusted device.

confirm_repository_trust:

> [elevate_not_confirmed] Nothing changed: the owner's device approved the request without recording which question it answered, so the answer was not counted, and the owner may believe it was. That request is closed, and the same app may give the same result. A new request can be made when the owner asks for one. The owner can limit this session to their trusted devices by answering it in Claude on the web or in the Claude desktop app, on a trusted device; a Claude phone app may not be able to answer it for this session.

## What would get it going

Sure way without this access: the owner starts a chat on the Mac themselves, as with the chat "Mac mini", and gives it the jobs.

Not proven, a refresh and a new sign-in did not help: the owner opens the helper chat in Claude on the web or in the Claude desktop app, on a trusted device, and asks there for the card again. Then the card is answered there.

## Not known yet

- How a Mac session's answers come back, and whether it can be sent further messages: not tested, there was no session.
- The watch for jobs on side/mac-jobs is not running. It starts once access works.
