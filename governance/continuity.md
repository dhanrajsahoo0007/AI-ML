# Continuity

**Status: stub.** Written in full in T-063. Risk R-12 (single owner of all accounts) stays `open` until this file
is complete and a second admin exists where the vendor allows one.

What the full version will cover:

- Every account the site depends on (`governance/vendors.yaml`, plus GitHub and the domain registrar), who owns it
  (all belong to `dhanrajsahoo.work@gmail.com`), where its recovery codes are kept, and who the second admin is.
- What a trusted person must do if the owner is unavailable: keep the site up, stop billing, answer data requests.
- How to restore the database from a backup (the restore drill in `governance/calendar.yaml`).
- Where the secrets are stored (names only, never values).

Nothing in this file may contain a password, recovery code or secret value.
