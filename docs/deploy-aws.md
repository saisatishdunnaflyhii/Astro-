# Deploying the update and download site to AWS

What it is: a private S3 bucket behind CloudFront (HTTPS only). It serves `index.html` (download page), `update.json` (the feed the app's "Check for updates" reads) and the installer under `downloads/`. Nothing else runs on AWS. The Astro backend stays on the user's machine.

## One-time setup (about 5 minutes, in the AWS console)

1. CloudFormation → Create stack → With new resources → Upload `infra/astro-hosting.yml`.
2. Stack name `astro-hosting`. `GitHubRepo` must match what follows `repo:` in the output of `gh api repos/<owner>/<name>/actions/oidc/customization/sub --jq .sub_claim_prefix` (repositories created after 2026-07-15 include numeric IDs). The default is set for this repository. If the account already has a GitHub OIDC provider (`token.actions.githubusercontent.com`), set `CreateGitHubOidcProvider` to `false`.
3. Tick the box that allows creating IAM resources, then create the stack.
4. From the Outputs tab, copy `RoleArn`, `BucketName`, `DistributionId` and `SiteUrl`.

## Connect GitHub (repository variables, none of these are secrets)

Settings → Secrets and variables → Actions → Variables, or with the CLI:

```
gh variable set AWS_ROLE_ARN   --body "<RoleArn>"
gh variable set AWS_REGION     --body "<the region you used>"
gh variable set S3_BUCKET      --body "<BucketName>"
gh variable set CLOUDFRONT_ID  --body "<DistributionId>"
gh variable set SITE_URL       --body "<SiteUrl, no trailing slash>"
```

## What happens next

- Nothing is published automatically. Pushes to `main` only run CI (format, typecheck, unit tests, e2e on Windows).
- To publish, check that CI passed on `main`, then run `Deploy to AWS` from the Actions tab (Run workflow) or with `gh workflow run deploy.yml`. It builds the installer with the feed URL baked in (`MAIN_VITE_UPDATE_URL`), then a separate job (the only one with AWS access, through OIDC, no stored keys) uploads the installer, then the page, then `update.json`, and refreshes the CDN.
- The role can only be assumed by this repository's `main` branch.
- Until the variables are set the deploy workflow skips itself, even when run by hand.

## Things to know

- The installer is not code-signed, so Windows SmartScreen warns. The download page shows its SHA-256.
- The app only tells the user an update exists and links to it; it never downloads or installs anything.
- `ASTRO_UPDATE_URL` at runtime overrides the baked-in feed.
- The bucket is kept (not deleted) if the stack is deleted.
