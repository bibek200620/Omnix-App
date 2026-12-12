# Transfer Omnix App to Omnix-hq

On December 12, 2026, `bibek200620/Omnix-App` was transferred to `Omnix-hq/Omnix-App` as the same repository. Its GitHub repository ID is **1482620717**. The following runbook preserves the pre-transfer procedure and records the checks required after transfer. [GitHub repository transfer guide](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository)

## Before transfer

1. Confirm organization administrator access, permission to create repositories, and availability of the destination name and fork network.
2. Review the compatibility PR and its CI results. Include a Windows x64 packaging and standard-user installation check, Android runtime instrumentation and in-place upgrade, and the platform checks in the [release guide](releasing.md). Check current Windows, Android, and Apple signing identities against earlier distributions wherever applicable.
3. Publish the verified compatibility release while the current repository path is active, then open the public release as a signed-out user. Confirm the tag, release ID, asset IDs, canonical names, digest and byte count. Test update discovery from the previous public build. Keep the original signing keys in their existing secure store.
4. Tell users to install the compatibility release before transfer. If an older build cannot find updates after the move, download the matching package once from the transferred repository’s release page and install over the existing app. Android debug and production use different package IDs and signing identities. Keep the existing variant to retain settings.
5. Capture the final baseline immediately before transfer. Save the results and contributor credits somewhere accessible to organization maintainers. Record unresolved review work, open PRs and any assigned issues that need reassignment.
6. Record repository rulesets, organization policy, required checks, Actions settings, environments, workflow variable names, GitHub App installation scope, deploy keys, webhooks and notification integrations. Record status and scope for credentials without copying secret values. Check the **release-signing** environment and the `PUBLISH_CONTRIBUTOR_CREDITS` opt-in. Contributor credit generation uses the built-in token.
7. Verify the hosted workspace and Omux integrations with an authorized test account and Mac host. Firebase and Supabase data stay in the existing services throughout the GitHub transfer. Keep the existing Firebase Android registrations and the Firestore database `omnix` in `asia-south1`. Keep the Supabase projects, user identities, RLS policies, device registration, Edge Functions, and the mobile OAuth redirect `in.co.omnix.workspace://auth/callback`. Follow the [backend guide](backend.md) for configuration. Account imports, Firestore staging and database cutovers are outside this migration.

### Baseline commands

These commands capture public GitHub data and the rules and workflow states visible to the authenticated maintainer. Append the current date, release approval, app verification and any organization-only settings to the saved record.

```sh
repo=Omnix-hq/Omnix-App
gh api "repos/$repo" --jq '{id,full_name,stargazers_count,forks_count,open_issues_count,default_branch,description,homepage,topics}'
gh api "repos/$repo/branches/main" --jq '{protected,sha:.commit.sha}'
gh issue list -R "$repo" --state open --limit 1000 --json number,title,assignees
gh pr list -R "$repo" --state open --limit 1000 --json number,title,isDraft,headRefName
gh api --paginate "repos/$repo/contributors?per_page=100" --jq '.[] | {login,contributions}'
gh api --paginate "repos/$repo/releases?per_page=100" --jq '.[] | {id,tag_name,draft,prerelease,assets:[.assets[] | {id,name,size,digest,download_count}]}'
gh api --paginate "repos/$repo/rulesets?includes_parents=true&per_page=100"
gh api --paginate "repos/$repo/actions/workflows?per_page=100" --jq '.workflows[] | {id,name,path,state}'
```

For a repository-owned ruleset, record `gh api "repos/$repo/rulesets/<ruleset-id>"`. Inspect any inherited organization rules in Settings. GitHub’s repository `open_issues_count` field includes open PRs. Use the separate lists for counts.

## Transfer and confirm the repository ID

1. In the current repository, go to **Settings → General → Danger Zone → Transfer ownership**. Choose **Omnix-hq** as the new owner and keep the repository name **Omnix-App**. Read GitHub’s confirmation and verify the target before proceeding.
2. Keep the old GitHub path available for GitHub’s redirect. Creating a new repository or fork at that path can permanently remove the redirects.
3. Query both routes. The ID returned must remain **1482620717**. Confirm that the old browser release link redirects to the new GitHub owner. Check the numeric asset API using a known release asset ID and verify that its binary download and SHA-256 are unchanged.

```sh
gh api repositories/1482620717 --jq '{id,full_name,default_branch}'
gh api repositories/1482620717/releases/latest --jq '{id,tag_name,html_url,assets:[.assets[] | {id,name,size,digest,download_count}]}'
git remote set-url origin https://github.com/Omnix-hq/Omnix-App.git
```

4. Compare stars, forks, issues, PRs, contributor history, release assets and baseline download counters. Review reassignment of issues and PRs, team access, branch rules and required checks, workflow states, release environment reviewers, webhook deliveries, and private vulnerability reporting.
5. Exercise the compatibility app on both sides of the transfer. Check Android update discovery and verified package installation, desktop release notices for matching assets, and iOS App Store or TestFlight handoff when a distribution link exists. Confirm workspace sign-in, pairing, Firebase push routing, reconnection and device registration with authorized accounts.
6. Update canonical URLs in README badges, installation and build references, package or contributor metadata, and private vulnerability reporting. Keep both trusted updater aliases and the numeric ID. Update Omux’s pairing CI checkout and release availability checks, links in the organization profile and community standards, issue templates when they reference the app, and website links under the website maintainer’s authorization. Open separate maintainer-reviewed PRs after the new repository is reachable.
7. Switch monitoring jobs to the canonical slug after the transfer. Preserve historical time series by keying Omnix App on repository ID `1482620717`. Treat old-slug redirects as aliases of the same project. Compare baseline and post-transfer run output before accepting the new monitoring configuration.

## Respond to a failed check

Pause the transfer before making it if update discovery, signing, contributor preservation or package verification fails. After transfer, keep the old path clear, preserve release history, and confirm the numeric ID before changing any updater code. If GitHub redirects or Actions policies are broken, record response codes, commit, release and asset IDs and contact GitHub Support as needed. Share a verified one-time upgrade link for affected users. Coordinate any ownership rollback with organization and GitHub administrators, and compare both ownership paths and the original repository ID afterward.

## Branch protection review

Review required PR checks and review requirements with the organization after transfer. The contributor workflow, pairing check and applicable package and runtime gates should be visible on the expected default branch. Confirm any environment approvers and limit token write permissions to the operations that require them. Treat ruleset adjustments as a separate maintainer action.
