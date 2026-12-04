/* global Application */

const BTT = Application('/Applications/BetterTouchTool.app');

const aerospace = '/opt/homebrew/bin/aerospace';

// BTT runs terminal commands without a TTY. Since AeroSpace v0.20.0,
// `workspace next|prev` refuses implicit (non-TTY) stdin, so pass --no-stdin.
// `focus <dir>` defaults to --boundaries workspace, which does nothing when a
// workspace holds a single window; move across monitors instead.
const focusAcrossMonitors = `${aerospace} focus --boundaries all-monitors-outer-frame`;

const shellTriggers = [
  {
    uuid: 'CODEX-BTT-AEROSPACE-WORKSPACE-NEXT',
    type: 100,
    description: '3 Finger Swipe Left',
    name: 'AeroSpace workspace next',
    command: `${aerospace} workspace --wrap-around --no-stdin next`,
    order: 10,
  },
  {
    uuid: 'CODEX-BTT-AEROSPACE-WORKSPACE-PREV',
    type: 101,
    description: '3 Finger Swipe Right',
    name: 'AeroSpace workspace previous',
    command: `${aerospace} workspace --wrap-around --no-stdin prev`,
    order: 20,
  },
  {
    uuid: 'CODEX-BTT-AEROSPACE-WORKSPACE-BACK',
    type: 104,
    description: '3 Finger Tap',
    name: 'AeroSpace workspace back and forth',
    command: `${aerospace} workspace-back-and-forth`,
    order: 30,
  },
  {
    uuid: 'CODEX-BTT-AEROSPACE-FOCUS-LEFT',
    type: 105,
    description: '4 Finger Swipe Left',
    name: 'AeroSpace focus left',
    command: `${focusAcrossMonitors} left`,
    order: 40,
  },
  {
    uuid: 'CODEX-BTT-AEROSPACE-FOCUS-RIGHT',
    type: 106,
    description: '4 Finger Swipe Right',
    name: 'AeroSpace focus right',
    command: `${focusAcrossMonitors} right`,
    order: 50,
  },
  {
    uuid: 'CODEX-BTT-AEROSPACE-FOCUS-DOWN',
    type: 107,
    description: '4 Finger Swipe Down',
    name: 'AeroSpace focus down',
    command: `${focusAcrossMonitors} down`,
    order: 60,
  },
  {
    uuid: 'CODEX-BTT-AEROSPACE-FOCUS-UP',
    type: 108,
    description: '4 Finger Swipe Up',
    name: 'AeroSpace focus up',
    command: `${focusAcrossMonitors} up`,
    order: 70,
  },
  {
    uuid: 'CODEX-BTT-RAYCAST',
    type: 110,
    description: '4 Finger Tap',
    name: 'Open Raycast',
    command: '/usr/bin/open -a Raycast',
    order: 80,
  },
];

const directTriggers = [
  {
    BTTUUID: 'CODEX-BTT-MISSION-CONTROL',
    BTTTriggerType: 102,
    BTTTriggerTypeDescription: '3 Finger Swipe Up',
    BTTTriggerClass: 'BTTTriggerTypeTouchpadAll',
    BTTPredefinedActionType: 5,
    BTTPredefinedActionName: 'Mission Control',
    BTTEnabled: 1,
    BTTEnabled2: 1,
    BTTOrder: 22,
  },
  {
    BTTUUID: 'CODEX-BTT-CMD-W',
    BTTTriggerType: 103,
    BTTTriggerTypeDescription: '3 Finger Swipe Down',
    BTTTriggerClass: 'BTTTriggerTypeTouchpadAll',
    BTTPredefinedActionType: 264,
    BTTPredefinedActionName: 'Send Keyboard Shortcut',
    BTTShortcutToSend: '55,13',
    BTTEnabled: 1,
    BTTEnabled2: 1,
    BTTOrder: 25,
  },
  {
    BTTUUID: 'CODEX-BTT-MIDDLE-CLICK',
    BTTTriggerType: 112,
    BTTTriggerTypeDescription: '3 Finger Click',
    BTTTriggerClass: 'BTTTriggerTypeTouchpadAll',
    BTTPredefinedActionType: 1,
    BTTPredefinedActionName: 'Middle Click',
    BTTEnabled: 1,
    BTTEnabled2: 1,
    BTTOrder: 90,
  },
];

const triggers = [
  ...shellTriggers.map((trigger) => ({
    BTTUUID: trigger.uuid,
    BTTTriggerType: trigger.type,
    BTTTriggerTypeDescription: trigger.description,
    BTTTriggerClass: 'BTTTriggerTypeTouchpadAll',
    BTTPredefinedActionType: 137,
    BTTPredefinedActionName: trigger.name,
    BTTTerminalCommand: trigger.command,
    BTTEnabled: 1,
    BTTEnabled2: 1,
    BTTOrder: trigger.order,
  })),
  ...directTriggers,
];

const existing = JSON.parse(BTT.get_triggers());
if (!Array.isArray(existing)) {
  throw new Error('BTT.get_triggers() did not return a JSON array');
}
const existingUuids = new Set(existing.map((trigger) => trigger.BTTUUID));
const existingCommands = new Map(existing.map((trigger) => [trigger.BTTUUID, trigger.BTTTerminalCommand]));

let addedTriggers = 0;
let updatedTriggers = 0;
for (const trigger of triggers) {
  if (existingUuids.has(trigger.BTTUUID)) {
    // Managed shell triggers follow the repository's command; nothing else
    // about an existing trigger is changed.
    if (trigger.BTTTerminalCommand && existingCommands.get(trigger.BTTUUID) !== trigger.BTTTerminalCommand) {
      BTT.update_trigger(trigger.BTTUUID, { json: JSON.stringify({ BTTTerminalCommand: trigger.BTTTerminalCommand }) });
      updatedTriggers += 1;
    }
    continue;
  }

  BTT.add_new_trigger(JSON.stringify(trigger));
  existingUuids.add(trigger.BTTUUID);
  addedTriggers += 1;
}

JSON.stringify({
  preservedExistingTriggers: existing.length,
  addedTriggers,
  updatedTriggers,
  managedTriggers: triggers.length,
});
