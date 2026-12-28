# shellcheck shell=bash
# What no release of the app may hold: a trace of the picture tour (Tour/), which is debug code. In one
# place, sourced by tools/build.sh, for the Release app of the simulator, and by tools/store.sh, for the
# app that goes to the App Store. It defines and runs nothing else.
#
# no_tour <the app> [<the Debug app>]: fails when the app holds one of the tour's launch keys or one of
# its fixtures. With the Debug app it also says which fixtures that one holds, so the log shows the
# search finds a fixture where one is.
no_tour() {
  local app=$1 debug=${2:-}
  local code=ios/SnowlightKit/Sources/SnowlightKit/Tour
  local fixtures=ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/tour
  local keys="" key_count=0 key="" held=0 count=0 fixture="" rel="" base="" name="" text=""
  # The keys looked for (M3 5.1): every "tour. literal in the tour's own code, so a key the
  # tour adds is looked for with no edit here. The check fails if the list is empty or has
  # no tour.name, so it cannot pass by finding nothing.
  keys=$(grep -rhoE '"tour\.[A-Za-z]+"' "$code" | tr -d '"' | LC_ALL=C sort -u || true)
  # Handed over whole, not by a pipe: a grep -q ends at its first find, and pipefail takes the writer's end for a miss.
  key_count=$(printf '%s\n' "$keys" | grep -c . || true)
  if [ "$key_count" -eq 0 ] || ! grep -qxF tour.name <<< "$keys"; then
    echo "::error::The tour's launch keys could not be read from $code (found $key_count, tour.name among them: no), so the Release app could not be looked at for them."
    return 1
  fi
  echo "The tour's launch keys, from the \"tour. literals in $code ($key_count): $(printf '%s\n' "$keys" | tr '\n' ' ')"
  while IFS= read -r key; do
    if grep -r -a -l -F -e "$key" "$app"; then
      echo "::error::The Release app holds the picture tour's launch key $key (the files above): debug code reached a release build."
      held=1
    fi
  done <<< "$keys"
  if [ "$held" -ne 0 ]; then return 1; fi
  echo "The Release app holds none of the $key_count launch keys."
  # Nor any of the tour's fixtures: every file under Fixtures/tour/, at any depth and of every
  # kind (M3 5.1). The app holds them only in the debug tour, each as the base64 text of its
  # source file on one line (Tour/TourFixtures.swift, which sync-fixtures.mjs writes from
  # Fixtures/tour/), never as a resource. Each fixture's whole text is looked for; its name
  # (without its extension) too, but only when the file is named tour-*: other names, such as
  # a bare tile number, are in the Release app anyway, in the bundled lines and the styles.
  while IFS= read -r fixture; do
    [ -f "$fixture" ] || continue
    count=$((count + 1))
    rel=${fixture#"$fixtures"/}
    base=$(basename "$fixture")
    name=${base%.*}
    text=$(base64 < "$fixture" | tr -d '\n')
    if grep -rqaF -e "$text" "$app"; then
      echo "::error::The Release app holds the tour fixture $rel (its whole base64 text): debug code reached a release build."
      held=1
    fi
    case "$base" in
      tour-*)
        if grep -rqaF -e "$name" "$app"; then
          echo "::error::The Release app holds the name of the tour fixture $rel ($name): debug code reached a release build."
          held=1
        fi
        ;;
    esac
    if [ -n "$debug" ]; then
      if grep -rqaF -e "$text" "$debug"; then
        echo "The Debug app holds the tour fixture $rel (${#text} base64 characters)."
      else
        echo "The Debug app does not hold the tour fixture $rel's base64 text."
      fi
    fi
  done < <(find "$fixtures" -type f | LC_ALL=C sort)
  if [ "$count" -eq 0 ]; then
    echo "::error::No tour fixture was found in $fixtures, so the Release app could not be looked at for one."
    return 1
  fi
  if [ "$held" -ne 0 ]; then return 1; fi
  echo "The Release app holds no trace of the picture tour: none of its $key_count launch keys and none of its $count fixtures."
}
