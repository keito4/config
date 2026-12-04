# ADR 0017: Manage BetterTouchTool Gesture Setup Through GitHub

## Status

Accepted

## Context

BetterTouchTool stores gesture configuration in local application state under the
user profile. Full BetterTouchTool exports and sync stores may contain personal
settings, generated metadata, device-specific identifiers, and backups that are
not suitable as a normal repository source of truth.

The macOS desktop setup now uses:

- AeroSpace for window focus and workspace movement.
- Raycast as the launcher.
- BetterTouchTool for gesture entry points.

The desired BetterTouchTool setup must preserve historical and manually-created
triggers while adding a small managed set of gestures.

## Decision

Manage BetterTouchTool through a JXA setup script:

- `script/macos/setup-bettertouchtool.js` is the GitHub-tracked source.
- The script adds missing `CODEX-BTT-*` triggers.
- When a managed `CODEX-BTT-*` shell trigger already exists and its terminal
  command differs from the repository, only its `BTTTerminalCommand` is updated
  (through `update_trigger`). Rerunning the script therefore brings existing
  installs up to date after a command change; every other field and every
  non-managed trigger is left as is.
- The script does not delete existing triggers, including older manual or backup
  restored triggers.
- BetterTouchTool remains installed and launched through the nix-darwin
  Homebrew and launchd configuration.
- BetterTouchTool preset exports stay local backups, not repository-managed
  artifacts.
- macOS native 3 and 4 finger swipe gestures are disabled by the nix-darwin
  configuration, so BetterTouchTool receives the swipes instead of the native
  space switching, Mission Control, and App Exposé gestures:
  - `nix/hosts/darwin/default.nix` sets `system.defaults.trackpad`
    `Trackpad{Three,Four}Finger{Horiz,Vert}SwipeGesture = 0` (written to both
    the built-in and Bluetooth trackpad domains) and `system.defaults.dock`
    `showMissionControlGestureEnabled` / `showAppExposeGestureEnabled = false`.
  - `nix/home/trackpad-gestures.nix` sets the `-currentHost` `NSGlobalDomain`
    `com.apple.trackpad.{three,four}Finger{Horiz,Vert}SwipeGesture = 0` through
    home-manager `targets.darwin.currentHostDefaults`, because nix-darwin has no
    `-currentHost` writer.
  - The 3 finger tap and 4 finger pinch settings are left to the user.

The managed gesture set is:

- 3 finger swipe left/right: AeroSpace workspace next/previous
  (`workspace --wrap-around --no-stdin next|prev`: BetterTouchTool runs terminal
  commands without a TTY, and since AeroSpace v0.20.0 `workspace next|prev`
  refuses implicit non-TTY stdin).
- 3 finger swipe up: open Mission Control through BetterTouchTool.
- 3 finger swipe down: send `Cmd+W`.
- 3 finger tap: AeroSpace workspace back-and-forth.
- 3 finger click: middle click.
- 4 finger swipe left/right/up/down: AeroSpace focus movement across monitors.
  (`focus --boundaries all-monitors-outer-frame <dir>`: the default
  `--boundaries workspace` does nothing when a workspace holds a single window,
  which is the usual layout on a multi-monitor desk.)
- 4 finger tap: open Raycast.

## Consequences

### Positive

- The expected gestures can be recreated from GitHub without committing
  BetterTouchTool's full local state.
- Past BetterTouchTool triggers are preserved by default.
- Window-management behavior stays centralized in AeroSpace.
- Launcher behavior stays centralized in Raycast.

### Negative

- Applying the setup still requires BetterTouchTool to be installed and scriptable
  on the local Mac.
- Only the terminal command of existing managed triggers is kept in sync.
  Changing another field of an existing managed trigger (gesture type, order,
  a non-shell action) still requires a manual cleanup or a new UUID.
- A hand edit to the terminal command of a managed `CODEX-BTT-*` trigger is
  overwritten the next time the script runs.
- With the native swipes disabled, 3 and 4 finger swipes do nothing while
  BetterTouchTool is not running.
- The native swipe gestures cannot be re-enabled from System Settings for long:
  the next `darwin-rebuild switch` writes them back to off.
- nix-darwin does not reload the trackpad driver settings, so the swipe change
  takes effect after the next login (or after running
  `/System/Library/PrivateFrameworks/SystemAdministration.framework/Resources/activateSettings -u`).

### Mitigation

- Keep local `.bttpreset` and ZIP backups for full restore scenarios.
- Prefer adding new stable `CODEX-BTT-*` UUIDs when introducing new gestures.
- Use the repository script for repeatable setup and BetterTouchTool exports for
  disaster recovery.
