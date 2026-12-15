# Shared football live database

Apply the original migration only on a fresh database. Apply the December migration once. It adds scoped publishing alongside the existing Pocky service-role function. Existing jobs can continue during the transition.

## Cutover

1. Record the previous release and back up the database. Confirm the project origin matches `supabaseUrl` in `leagues.json`.
2. Apply [the forward migration](migrations/202612140001_scoped_publishers.sql) as the database owner. Existing snapshots remain publicly readable. The registry controls only scoped writes. Sites filter public scores by league and season.
3. For each site, generate a distinct cryptographically random 32-byte secret represented as 64 lowercase hexadecimal characters in a password manager. Store it as the site's Actions secret `FOOTBALL_PUBLISH_TOKEN`. Run `python register_publisher.py` locally from the repository root with the deployment's `FOOTBALL_LEAGUE` selected. Enter the same token at the hidden prompt. Verify the printed ID and active season. Run only the resulting SQL in the project SQL editor. This stores the SHA-256 digest. Repeating this step rotates the token or updates the active season. Never commit tokens or pass them on a command line.
4. Deploy the updated workflow and application to the site. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for the shared project. Keep the original service-role credential only for rollback until the legacy path is retired. Keep `ESPN_S2`, `SWID` and the publisher token separate per deployment. The browser only needs the publishable key. The Worker needs only GitHub dispatch access.
5. With a validated current-season baseline and active matchup, run one controlled manual live refresh per league. Check for a scoped publication and successful public readback. Confirm the first site's row remains intact when the second publishes. Check the website, then re-enable automatic refresh and follow the [Worker guide](../ops/cloudflare-live-scheduler/README.md). An inactive or changed fantasy period can trigger a full reconciliation instead. That does not verify a live write.

To suspend a site, stop its jobs and disable its registry row. Pocky can roll back to the original two-argument function until you revoke service_role execution on public.publish_football_snapshot(jsonb,text) and remove the legacy credential. Never rerun the original migration on an existing database.

## Deployment boundaries

One Worker dispatches to a list of deployment repositories. Each repository owns one website, its own Git history and workflow secrets, and its own selected slug. The workflow rejects a mismatched dispatch before collection. Each site still checks NFL eligibility and fetches its own ESPN fantasy scores. Schedule completion state is separate by slug and season. Only current snapshots share the Supabase table. A league's private publisher credential cannot be used to update a different league or season.

## Offline SQL test

Use an empty disposable PostgreSQL instance with roles `anon`, `authenticated` and `service_role`. Run the original migration, [fixture](tests/before.sql), forward migration and [assertions](tests/after.sql) in order as the database owner. The tests use predictable tokens and exercise publisher revocation. Never run the fixtures on a hosted project.
