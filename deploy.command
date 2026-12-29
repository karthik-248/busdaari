#!/bin/bash
# Pushes Busdaari to GitHub with this Mac's own GitHub sign-in. GitHub then deploys the site.
cd "$(dirname "$0")" || exit 1
if command -v gh >/dev/null && ! gh auth status >/dev/null 2>&1; then gh auth login --hostname github.com --git-protocol https --web --scopes workflow && gh auth setup-git; fi
if git push -u origin main; then echo; echo "Done. The site will be live in a few minutes at https://karthik-248.github.io/busdaari/"
else echo; echo "GitHub didn't accept the push. Open this folder in VS Code, choose Source Control, then Sync Changes, and sign in when it asks."; fi
