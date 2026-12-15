# Releasing Footprint

Push a stable version tag from the reviewed commit containing the release workflow. Regular commits and pull requests do not publish packages.

1. Update the version in `package.json` and `.claude-plugin/plugin.json`. Update the README for changed behaviour. Commit and push the branch.
2. Check that `npm view footprint-ai version` returns an older version. Use a fresh version for every release.
3. For example, for version 0.2.1 run `git tag -a v0.2.1 -m "Footprint 0.2.1"` and `git push origin refs/tags/v0.2.1`.
4. Watch **Publish Footprint** in GitHub Actions. The workflow checks the tag, runs CI, installs the packed archive, verifies real CAD exports with and without services, publishes the tested archive and compares its integrity with npm's latest tag.
5. In a new project test `npx footprint-ai@latest install`. Existing project copies are left unchanged.

Only the publish job needs an OIDC identity. Keep npm trusted publishing configured for `yogeshsince2023/Footprint`, workflow `publish.yml` and environment `npm-release`. The environment allows version tags only. Limit write and tag creation permissions to trusted maintainers.

If publication times out, check the registry before rerunning anything. If the version is already present, compare its integrity with the workflow artifact. Never move a published tag or reuse a published version.
