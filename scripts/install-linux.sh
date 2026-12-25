#!/bin/sh
# Installs SkyBlock Planner on Linux and adds it to the app launcher, for this user only.
# Run it again to get the newest version. To remove the app: sh install-linux.sh --uninstall
# If this system has WebKitGTK, the app runs on it and not on the older one inside the AppImage, which draws
# far fewer frames on some PCs (14 instead of 60 a second on one with NVIDIA). --appimage keeps the AppImage's own.
set -eu

REPO=${PLANNER_REPO:-https://github.com/verplent/skyblock-planner} # Another address is only for testing.
APPS="$HOME/Applications"
APP="$APPS/SkyBlock-Planner.AppImage"
SYSTEM="$APPS/SkyBlock-Planner" # The program from the AppImage, for this system's WebKit.
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
ENTRY="$DATA/applications/skyblock-planner.desktop"
ICON="$DATA/icons/hicolor/512x512/apps/skyblock-planner.png"

refresh() {
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$DATA/applications" || true
  command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -t "$DATA/icons/hicolor" 2>/dev/null || true
}

if [ "${1:-}" = "--uninstall" ]; then
  rm -f "$APP" "$ENTRY" "$ICON"
  rm -rf "$SYSTEM"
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

START="$APP"
rm -rf "$SYSTEM"
if [ "${1:-}" != "--appimage" ] && { { ldconfig -p || /sbin/ldconfig -p; } 2>/dev/null | grep -q 'libwebkit2gtk-4\.1\.so\.0 '; }; then
  mkdir -p "$SYSTEM"
  # Run by the launcher. Also after an update replaced the AppImage: it then takes the new program out first.
  cat > "$SYSTEM/start" <<EOF
#!/bin/sh
# Starts SkyBlock Planner on this system's WebKit. Written by install-linux.sh.
dir="$SYSTEM"; app="$APP"
if [ ! -x "\$dir/sky-block-planner" ] || [ "\$app" -nt "\$dir/sky-block-planner" ]; then
  rm -rf "\$dir/new" && mkdir -p "\$dir/new" && cd "\$dir/new" &&
    "\$app" --appimage-extract usr/bin/sky-block-planner >/dev/null 2>&1 &&
    mv -f squashfs-root/usr/bin/sky-block-planner "\$dir/sky-block-planner" &&
    touch "\$dir/sky-block-planner" # Newer than the AppImage now, until an update replaces it.
  cd / && rm -rf "\$dir/new"
fi
# Something this program needs is missing on the system: the AppImage brings it.
if [ ! -x "\$dir/sky-block-planner" ] || ldd "\$dir/sky-block-planner" 2>/dev/null | grep -q 'not found'; then
  exec "\$app" "\$@"
fi
# APPIMAGE lets updates replace the AppImage; PLANNER_LAUNCHER starts the app again through this file.
APPIMAGE="\$app" PLANNER_LAUNCHER="\$0" exec "\$dir/sky-block-planner" "\$@"
EOF
  chmod +x "$SYSTEM/start"
  START="$SYSTEM/start"
fi

cat > "$ENTRY" <<EOF
[Desktop Entry]
Type=Application
Name=SkyBlock Planner
Comment=Hypixel SkyBlock progression and recipe planner
Exec="$START" %U
Icon=skyblock-planner
Terminal=false
Categories=Game;
StartupWMClass=sky-block-planner
EOF
refresh

echo "SkyBlock Planner is installed. Open it from your app launcher."
if [ "$START" != "$APP" ]; then
  echo "It runs on this system's WebKit. To use the one inside the AppImage instead: sh install-linux.sh --appimage"
  # WebKit plays the timer's and the pop-ups' sounds through GStreamer, which the AppImage would have brought along.
  if command -v gst-inspect-1.0 >/dev/null 2>&1 && ! gst-inspect-1.0 autoaudiosink >/dev/null 2>&1; then
    echo "For the timer's and the pop-ups' sounds, install your system's GStreamer good plugins (for example gst-plugins-good or gstreamer1.0-plugins-good)."
  fi
fi
if ! command -v fusermount >/dev/null 2>&1 && ! command -v fusermount3 >/dev/null 2>&1; then
  echo "AppImages need FUSE to start. Install your system's fuse package (for example fuse2 or libfuse2)."
fi
