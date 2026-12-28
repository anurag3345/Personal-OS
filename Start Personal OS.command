#!/bin/zsh -l
# Double-click this file to start Personal OS. Close its window, or press Ctrl+C, to stop.
cd "${0:A:h}" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && ! command -v node >/dev/null && source "$HOME/.nvm/nvm.sh"
URL=http://localhost:5200

stop_with() { echo "\n$1\n"; read -k 1 "?Press any key to close."; exit 1; }

if curl -s "$URL/manifest.webmanifest" | grep -q "Personal OS"; then
  echo "Personal OS is already running."
  open "$URL"
  exit 0
fi
command -v node >/dev/null || stop_with "Node.js is not installed. Get it from https://nodejs.org, then open this file again."
node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)' \
  || stop_with "Node.js $(node -v) is too old. Get version 22.13 or newer from https://nodejs.org."

# After an update, install and build again. Otherwise start right away.
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  echo "Installing. This takes a minute or two the first time."
  npm install --no-fund --no-audit || stop_with "The installation did not finish. Check your internet connection and try again."
fi
if [ ! -f .next/BUILD_ID ] || [ -n "$(find app src server database public next.config.ts proxy.ts package-lock.json -newer .next/BUILD_ID -print -quit)" ]; then
  echo "Preparing the app."
  npm run build || stop_with "The app could not be prepared. The message above says why."
fi

(for _ in {1..60}; do curl -s -o /dev/null "$URL" && open "$URL" && break; sleep 0.5; done) &
echo "\nPersonal OS is at $URL. Keep this window open while you use it.\n"
npm start || stop_with "Personal OS stopped. If the message above says the address is in use, close the other program first."
