# Versions and releases

The version is set in one place, `version` in `server/package.json`. The dashboard shows it under **Settings → About**.

Versions follow [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`.

| Change | Example |
|---|---|
| Bug fixes only | 0.1.0 → 0.1.1 |
| New features | 0.1.1 → 0.2.0 |
| First version considered stable | 1.0.0 |
| After 1.0.0, a change that breaks the API or needs manual steps to update | 1.4.2 → 2.0.0 |

Versions below 1.0.0 are marked as pre-releases on GitHub.

## Making a release

1. On `dev`, set the new version: `cd server && npm version 0.2.0 --no-git-tag-version`.
2. In `CHANGELOG.md`, move the entries from **Unreleased** to a section such as `## [0.2.0] - 2027-01-15`, and update the links at the bottom.
3. Update an existing install and publish a stream from an encoder.
4. Merge `dev` into `main` with a pull request.
5. Tag the merged commit and push the tag:

   ```sh
   git switch main
   git pull
   git tag -a v0.2.0 -m "Castnody 0.2.0"
   git push origin v0.2.0
   ```

GitHub then tests that version and creates a **draft** release with the changelog text. Check it, then publish it. The workflow stops if the tag, `server/package.json` and `CHANGELOG.md` do not agree.

## Website

The site is in `website/`, and its docs pages are built from the Markdown files in `docs/`. To see it locally, run `npm install` and `npm run build` in `website/`, then serve the `_site` folder. It is published by the **Website** workflow when changes reach `main`. GitHub Pages has to be turned on once, under **Settings → Pages → Source → GitHub Actions**.
