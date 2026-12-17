# Releasing Footprint

Changes to distributed skill files, the installer, plugin metadata or package.json on main trigger publish.yml. Documentation-only README changes do not publish. Choose the next minor or major version in package.json and .claude-plugin/plugin.json before pushing. When the committed version equals the registry release, the workflow increments the patch version automatically.

CI tests on three operating systems and verifies exports from the packed archive. The record job uses the GitHub Actions token to push the version metadata and tag atomically after testing. It refuses to overwrite a newer main commit. Pull main before making the next change.

The npm-release environment accepts main and version tags. Only the publish job has OIDC permission for npm. It verifies the public archive checksum. Restrict write access to trusted maintainers.

For a failed publication, check npm before retrying. If the tested tag exists and the package is still unpublished, rerun the failed publish job. Never move a published tag. Existing project installs from before 0.3.0 require one manual update. See the README.
