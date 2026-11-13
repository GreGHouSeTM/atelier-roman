# Atelier Roman

Private repository for the Atelier Roman writing studio.

## Import initial de la source

The verified source import workflow is configured at `.github/workflows/import-source.yml`.

1. Upload the provided `atelier-roman-source-clean.zip` into `bootstrap/` on branch `main`.
2. GitHub Actions verifies the archive SHA-256 and extracts the application to the repository root.
3. The workflow commits the imported source to `main`.

The import workflow requires GitHub Actions to be enabled and the repository's Actions token to have `contents: write` permission.

See [bootstrap/README.md](bootstrap/README.md) for the expected checksum.
