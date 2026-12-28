#!/bin/zsh -l
# Runs Personal OS so that code changes show up at once. Keep its window open; Ctrl+C stops it.
cd "${0:A:h:h}" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && ! command -v node >/dev/null && source "$HOME/.nvm/nvm.sh"
echo "\nPersonal OS will be at http://localhost:5200. Keep this window open while you use it.\n"
exec npm run dev
