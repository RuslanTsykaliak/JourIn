/**
 * Finds accounts whose stored email matches ignoring case. Accounts created before
 * emails were lowercased may be stored as "Foo@x.com"; callers re-check with sameEmail.
 */
export interface UserLookup<U> {
  /** Oldest account first. `normalizedEmail` is already trimmed and lowercased. */
  findUsersByEmailIgnoringCase(normalizedEmail: string): Promise<U[]>;
}
