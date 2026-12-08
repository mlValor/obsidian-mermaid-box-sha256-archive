# Releasing Mermaid Box

## Version policy

Mermaid Box uses a two-part product version such as `0.3` or `0.4`.

Obsidian requires a three-part semantic version in `manifest.json`, and a GitHub
Release tag must exactly match that manifest version. To satisfy both systems:

| Surface | Format | Example |
| --- | --- | --- |
| Product / GitHub Release title | `x.y` | `Mermaid Box 0.3` |
| Manifest, Git tag, GitHub Release tag | `x.y.0` | `0.3.0` |

Routine fixes accumulate on `main` and ship in the next `x.(y+1).0` milestone.
Do not create routine patch releases. An emergency compatibility or security
fix may exceptionally use `x.y.z`, where `z > 0`.

Published tags are immutable.

## Repository prerequisites

The repository must remain public and contain:

- `README.md`
- `LICENSE`
- `manifest.json` on the default `main` branch
- `main.js`, `manifest.json`, and `styles.css` in the matching GitHub Release

Validate release metadata locally:

```powershell
npm run build
npm run test:release
```

## Create a stable release

1. Complete the manual Obsidian regression matrix.
2. Merge the feature branch into `main`.
3. Set the next technical milestone version:

   ```powershell
   npm version 0.4.0 --no-git-tag-version
   npm run build
   npm run test:core
   npm run test:mermaid
   npm run test:visual-editor
   npm run test:release
   ```

4. Commit the release:

   ```powershell
   git add package.json package-lock.json manifest.json versions.json README.md RELEASING.md
   git commit -m "chore: release 0.4"
   git push origin main
   ```

5. Create and push an annotated tag that exactly matches `manifest.json`:

   ```powershell
   git tag -a 0.4.0 -m "0.4.0"
   git push origin 0.4.0
   ```

6. The `Release Obsidian plugin` workflow creates a draft GitHub Release with
   `main.js`, `manifest.json`, and `styles.css`.
7. Verify the assets, add release notes, and publish the Release.

## Submit to the Obsidian community directory

The initial submission is performed once:

1. Sign in to <https://community.obsidian.md>.
2. Link the GitHub account that owns the public repository.
3. Open `Set up and claim > Add a plugin or theme`.
4. Submit `https://github.com/mlValor/obsidian-mermaid-box`.
5. Resolve automated review feedback by committing fixes and publishing a new
   versioned Release.

The directory reads `manifest.json` from the default branch and downloads plugin
assets from the GitHub Release whose tag matches that manifest version.

## Automated workflows

- `.github/workflows/ci.yml` runs build and all automated test suites on pull
  requests and pushes to `main`.
- `.github/workflows/release.yml` runs on a version tag, verifies that the tag
  matches the manifest, creates signed artifact attestations, and opens a draft
  GitHub Release.
- Both workflows use `actions/checkout@v7` because the repository uses Git's
  SHA-256 object format. Older checkout actions initialize a SHA-1 repository
  and fail before fetching source.
- Both workflows use Node 24 because the current Mermaid/undici dependency tree
  requires Node 22 or newer.
