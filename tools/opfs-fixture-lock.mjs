/** Serialize independent acceptance-port reads/inventories with the mounted vault writer. */
export function withOpfsFixtureLock(fixture, operation, locks = globalThis.navigator?.locks) {
  if (!fixture.mounted || !locks) { return operation(); }
  return locks.request("vault-dotnet:" + fixture.root, operation);
}
