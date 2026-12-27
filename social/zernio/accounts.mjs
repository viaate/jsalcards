// The accounts this tool may post to: @snowlightmap on Instagram and on TikTok, and no other.
export const NAME = 'snowlightmap';

const plain = (name) =>
  String(name ?? '')
    .replace(/^@/, '')
    .toLowerCase();

/** The accounts named @snowlightmap that are connected, by platform. Reads only. */
export async function ours(v2) {
  const found = new Map();
  for await (const account of v2.accounts.listAccountsAll({ query: { limit: 100 } })) {
    if (plain(account.username) !== NAME) continue;
    found.set(account.platform, [...(found.get(account.platform) ?? []), account]);
  }
  return found;
}

/** The one account for `platform`, or an error that says what is wrong with it. */
export function accountFor(accounts, platform) {
  const named = accounts.get(platform) ?? [];
  if (named.length !== 1) {
    throw new Error(
      `Found ${named.length} ${platform} accounts named @${NAME}, need exactly one. See "accounts"; "connect ${platform}" connects it.`,
    );
  }
  const [account] = named;
  if (
    account.status !== 'connected' ||
    account.isActive === false ||
    account.needsReconnection === true
  ) {
    throw new Error(
      `@${NAME} on ${platform} is not connected any more (${account.status}). Run "connect ${platform}" and approve it.`,
    );
  }
  if (account.isEnabled === false) throw new Error(`@${NAME} on ${platform} cannot be posted to.`);
  return account;
}

/** Stops unless every place `post` goes to is one of our accounts. */
export function mustBeOurs(post, accounts) {
  const ids = new Set([...accounts.values()].flat().map((a) => a.id));
  if (post.platforms.length === 0 || !post.platforms.every((leg) => ids.has(leg.accountId))) {
    throw new Error(`Post ${post.id} is not one of @${NAME}. Nothing was done.`);
  }
}
