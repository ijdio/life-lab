#!/bin/bash
# Life Lab: full-screen emergence screensaver. Steam (Game Mode) runs this as a non-Steam shortcut.
# Mirrors flame-lab/viewer/flames.sh: Flatpak Chrome, kiosk, own profile, read-only repo access.
DIR="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
PROFILE="$HOME/.var/app/com.google.Chrome/data/lifelab-profile"
flatpak run --filesystem="$DIR":ro --filesystem=/run/udev:ro com.google.Chrome \
  --user-data-dir="$PROFILE" --kiosk --start-fullscreen --no-first-run --no-default-browser-check \
  --noerrdialogs --disable-session-crashed-bubble --disable-infobars --disable-features=Translate \
  --check-for-update-interval=31536000 --disable-background-networking --disable-component-update \
  ${LIFELAB_DEBUG:+--remote-debugging-port=9334} --password-store=basic \
  "file://$DIR/index.html?kiosk=1${1:+&$1}" &
CHILD=$!
# Steam's "Exit game" signals this script; Flatpak doesn't forward it, so end Chrome by its profile.
stop() { pkill -TERM -f -- "--user-data-dir=$PROFILE"; wait "$CHILD"; exit 0; }
trap stop TERM INT HUP
wait "$CHILD"
