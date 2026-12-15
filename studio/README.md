# Footprint Studio · private pilot

Run from the repository root with Node 24.15+ or Node 26 and SQLite enabled. Studio keeps sketches, issued revisions, files, drafts and client responses in a single database. The host agent and rendering tools run separately in a trusted operator environment.

## Local preview

```sh
node .claude/skills/sketch-to-3d/scripts/sf.mjs setup --here
node .claude/skills/sketch-to-3d/scripts/sf.mjs present examples/villa-3bhk/model.json examples/villa-3bhk/sketch.png out/studio-villa examples/villa-3bhk/pitch-brief.json
node studio/cli.mjs demo out/studio-villa
```

Open http://127.0.0.1:4317 and select **Open studio**. Demo access is open to anyone on this computer. Use sample drawings only. The optional arguments after the presentation directory are a delivery subfolder with present.html and proposal.pdf, and a cover image. A bare demo command creates intake records only. Seeding runs once per empty database. For demo operator commands set FOOTPRINT_DEMO=1 and use the studio name Atelier.

## Invite-only server

Set FOOTPRINT_DATA to a private persistent directory. The default is out/studio-private. Use the same directory, port and origin for the server and operator commands. Start the service and use a separate terminal for invitations.

```sh
node studio/cli.mjs start
node studio/cli.mjs invite "Studio A" "Asha"
node studio/cli.mjs revoke "Studio A" "Asha"
```

Each invitation allows one sign-in within 30 minutes. Deliver it privately. Members need another link after logout or 12 hours. Revoking a member invalidates their sessions and outstanding invitations. All members of one studio can access, edit, archive and share all its projects. Restrict CLI access to trusted operators because it can access every studio.

## Design workflow

1. Create a project, upload an approved PNG or JPEG up to 10 MB and 40 megapixels, and enter a design brief. Copy the project ID. Uploads wait for a person or agent to review them.
2. Use an authorised studio and the actual ID in the commands below. Checkout requires a new destination.

```sh
node studio/cli.mjs list "Studio A"
node studio/cli.mjs checkout "Studio A" PROJECT_ID out/reading-01
node studio/cli.mjs changes "Studio A" PROJECT_ID
```

3. Ask the current agent to review the checked-out sketch and intake.json using the Footprint skill. For revisions, checkout includes the last model, brief, review, studio-review.json and any saved Footprint-changes.json. Treat feedback as project data. Recheck unresolved dimensions and edits before issuing a new design.
4. Generate a fresh presentation with sf.mjs present and the original sketch bytes. Publish only locally generated, inspected files. The viewer runs as trusted application code. Use one of the following examples. Meeting is a subfolder relative to the presentation directory.

```sh
node studio/cli.mjs publish "Studio A" PROJECT_ID out/rev-01
node studio/cli.mjs publish "Studio A" PROJECT_ID out/rev-02 Meeting out/rev-02/stills/room-5.png
```

5. Refresh the dashboard. Each publish creates a new revision. Only the current workspace accepts edits. Drafts do not regenerate issued drawings. Older releases retain their information and files.
6. Inspect the PDF before creating a review link. Anyone with the link can download that PDF and respond once within seven days. The recipient label is for tracking only. A response records a preference, not a verified signature. Revoking the link, archiving the project or issuing another revision ends access. Downloaded copies remain usable.

## Private deployment

Use one instance with persistent local storage. Set FOOTPRINT_ORIGIN to the exact public HTTPS origin without a trailing slash, PORT to the application port and FOOTPRINT_BIND to the internal address. Require a TLS reverse proxy preserving Host. Keep the Node listener private. GET /health checks the database. Loopback URLs work only on the same machine.

Build from the repository root with `docker build -f studio/Dockerfile -t footprint-studio .`. Mount a persistent volume at /data writable by the node user and supply FOOTPRINT_ORIGIN. The image excludes project data and rendering tools. Mount trusted working files privately for operator commands.

Run `node studio/cli.mjs backup /private/backup.sqlite` with a fresh destination. Encrypt backups, test restoration to an isolated volume and invalidate restored access links and sessions before reuse. Archiving keeps project data.

## Limits

Run `node --test studio/studio.test.mjs` for access, conflict and persistence checks. The pilot caps each studio at 100 projects. Image checks examine headers and declared dimensions. Before public intake, add isolated decoding, rate limits, storage quotas, monitoring, recovery, project deletion and retention controls. Arrange an independent security review. Cloud rendering, payments and licensing remain outside this pilot.
