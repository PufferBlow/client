import { listAccounts } from "../../services/accounts";
import { getActiveAccountId } from "../../services/auth";

/** False on a server joined with an account from another one: the password, and what recovers it, are kept there. */
export function useHasPasswordHere(): boolean {
  const id = getActiveAccountId();
  return !listAccounts().some((account) => account.id === id && account.membership);
}
