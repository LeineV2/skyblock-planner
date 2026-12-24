#!/bin/sh
# Installs SkyBlock Planner on Linux and adds it to the app launcher, for this user only.
# Run it again to get the newest version. To remove the app: sh install-linux.sh --uninstall
set -eu

REPO=${PLANNER_REPO:-https://github.com/verplent/skyblock-planner} # Another address is only for testing.
APPS="$HOME/Applications"
APP="$APPS/SkyBlock-Planner.AppImage"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
ENTRY="$DATA/applications/skyblock-planner.desktop"
ICON="$DATA/icons/hicolor/512x512/apps/skyblock-planner.png"

refresh() {
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$DATA/applications" || true
  command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -t "$DATA/icons/hicolor" 2>/dev/null || true
}

if [ "${1:-}" = "--uninstall" ]; then
  rm -f "$APP" "$ENTRY" "$ICON"
  refresh
  echo "SkyBlock Planner is removed. Your progress stays in ~/.local/share/io.github.verplent.skyblockplanner."
  exit 0
fi

if [ "$(uname -m)" != "x86_64" ]; then
  echo "SkyBlock Planner is only built for x86_64 Linux." >&2
  exit 1
fi

fetch() { # url file
  if command -v curl >/dev/null 2>&1; then curl -fL --progress-bar -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then wget -q --show-progress -O "$2" "$1"
  else echo "Needs curl or wget to download the app." >&2; exit 1
  fi
}

mkdir -p "$APPS" "$(dirname "$ENTRY")" "$(dirname "$ICON")"
trap 'rm -f "$APP.part"' EXIT
echo "Downloading SkyBlock Planner..."
# Into a separate file first, so that a broken download doesn't replace a working app.
fetch "$REPO/releases/latest/download/SkyBlock-Planner-x86_64.AppImage" "$APP.part"
chmod +x "$APP.part"
mv -f "$APP.part" "$APP"
fetch "$REPO/raw/main/src-tauri/icons/icon.png" "$ICON" 2>/dev/null || echo "The icon was not downloaded. The app works without it."

cat > "$ENTRY" <<EOF
[Desktop Entry]
Type=Application
Name=SkyBlock Planner
Comment=Hypixel SkyBlock progression and recipe planner
Exec="$APP" %U
Icon=skyblock-planner
Terminal=false
Categories=Game;
StartupWMClass=sky-block-planner
EOF
refresh

echo "SkyBlock Planner is installed. Open it from your app launcher."
if ! command -v fusermount >/dev/null 2>&1 && ! command -v fusermount3 >/dev/null 2>&1; then
  echo "AppImages need FUSE to start. Install your system's fuse package (for example fuse2 or libfuse2)."
fi
