# Git workflow

Do not edit, commit, or push directly on `master`. Before making changes, inspect the working tree and create or switch to a task branch. Preserve existing work and use the normal project working folder so the user can test changes there. Never create or work in a separate worktree unless the user explicitly approves it for the current task. If another task owns the checkout and its work cannot be preserved safely, ask the user how to proceed instead of creating a worktree.

Track changes with GitHub issues and integrate them through pull requests targeting `master`. Use a purpose-based branch prefix such as `feat/`, `fix/`, `bug/`, `chore/`, `docs/`, `refactor/`, or `test/`; never use the `codex/` prefix. Include the issue number when known, for example `fix/<issue-number>-<short-description>`. Link the issue in the pull request, describe the resulting behavior, and report the checks actually run. Include documentation and a root product changelog entry when the change needs them.

Use the GitHub plugin for GitHub operations such as issues, pull requests, reviews, CI workflows, merges, and releases. Do not use the GitHub CLI or browser UI for these operations.

Release-creation exception: when the user explicitly requests release publication and the connected GitHub plugin does not expose release creation, the GitHub CLI may be used to create that release. Use the plugin for the release preparation PR, merges, and workflow monitoring. Docker publication must still wait for the full source-code release verification workflow. The project ships source releases and a Docker image. Modules are private workspaces; npm distribution and installer tooling have been removed. pnpm is the only supported package manager.

Before pushing changes to a pull request, run `pnpm format` and `pnpm format:check`. Fix every failure before pushing, and report any additional checks actually run in the pull request.

# Local development

Always use `https://saas.izzi.nl` when opening, checking, or sharing SaaS portal development URLs. The user's nginx setup proxies this hostname to the development server at `localhost:3052`. Preserve the path when converting a local development URL, for example `http://localhost:3052/signup` becomes `https://saas.izzi.nl/signup`. Use this public development URL even when the development server prints a localhost, IP address, or wildcard URL.

After starting the SaaS portal development server, always open `https://saas.izzi.nl` in the visible internal browser and verify that the page loads. Keep the tab open for the user.

# Forms

When creating or editing forms in this project, use Nuxt UI's `UForm` and Nuxt UI form components with a Zod validation schema. Display validation errors through Nuxt UI. Disable browser-native form validation with `novalidate`; do not rely on native constraint validation or browser validation popups.

# Modals

Always conditionally mount modal components and bind their open state two ways: use `v-if="isOpen"` together with `v-model:open="isOpen"`. Keep any selected entity or form input separate from the open-state boolean; closing a modal must not require clearing those values. Apply this pattern to `UModal`, `ConfirmationModal`, and all custom modal components.
