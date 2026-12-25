/**
 * The X accounts of districts, for the owner to copy into a post they send by hand. The file is
 * made from pipeline/config/x-accounts.json (docs/social.md, "Accounts of districts"): each was read
 * from the district's own homepage and checked. No automatic post ever uses one.
 */
import file from './x-accounts.json';

const ACCOUNTS: Readonly<Record<string, string | undefined>> = file;

/** A district's account without its "@" ("ElmfordK12"), by NCES id, or null where we are sure of none. */
export function accountOf(id: string): string | null {
  return ACCOUNTS[id] ?? null;
}
