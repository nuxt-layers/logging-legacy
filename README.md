# Logging

Framework-independent technical diagnostics service and optional protected Nuxt presentation. See [CONTRACT.md](CONTRACT.md) and [STORAGE-REGISTER.md](STORAGE-REGISTER.md). Rebuilt development candidate; no operational acceptance is asserted.

## Verification

`pnpm test` builds and runs headless tests in `tests/server`. For live tests, start the independent logging-test consumer with its documented PostgreSQL and session configuration. Set `LOGGING_TEST_TOKEN` in the test terminal to the same value as the host; optionally set `LOGGING_TEST_URL` (default http://127.0.0.1:3107). Run `pnpm test:http`. For `pnpm test:app`, install Playwright in the test host and set `LOGGING_TEST_HOST` to the absolute path of that host repository. Install Chromium using the host's Playwright CLI. Live tests are owned here, not duplicated in the host.

## Shared development checks

The canonical Development Tools package supplies `pnpm toolchain:verify`, `pnpm toolchain:drift`, `pnpm toolchain:sync`, `pnpm check:layout` and `pnpm check:package`. `toolchain:sync` explicitly updates declarations; regenerate and commit the lockfile after any dependency change. Logging-specific contract, composition and service tests remain in this repository.
