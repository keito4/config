const fs = require('fs');
const path = require('path');

const repoPath = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(repoPath, relativePath), 'utf8');
}

describe('AeroSpace window management and BetterTouchTool gestures', () => {
  test('AeroSpace owns window management and tiles windows where they open', () => {
    const aerospaceConfig = readRepoFile('dot/aerospace.toml');

    expect(aerospaceConfig).toContain('config-version = 2');
    expect(aerospaceConfig).toContain('start-at-login = true');
    expect(aerospaceConfig).toContain('auto-reload-config = true');
    expect(aerospaceConfig).toContain('persistent-workspaces = ["1", "2", "3", "4", "5", "6", "7", "8", "9"]');
    expect(aerospaceConfig).toContain('inner.horizontal = 6');
    expect(aerospaceConfig).toContain('outer.top =        6');
    expect(aerospaceConfig).toContain("default-root-container-layout = 'tiles'");

    // アプリ毎の専用ワークスペース割当は撤廃済み。各アプリを別ワークスペースへ
    // 固定するとアプリ間フォーカス移動のたびに表示ワークスペースが切り替わり、
    // 直前のアプリが画面から消えてしまうため。撤廃後はウィンドウが開いた場所に
    // タイルされ、同一ワークスペース上で自由にパネル分割できる。
    expect(aerospaceConfig).not.toContain('[[on-window-detected]]');
    expect(aerospaceConfig).not.toContain('if.app-id');
  });

  test('BetterTouchTool gesture setup is GitHub-managed and preserves existing triggers', () => {
    const bttSetup = readRepoFile('script/macos/setup-bettertouchtool.js');
    const adr = readRepoFile('docs/adr/0017-manage-bettertouchtool-gestures.md');

    expect(fs.existsSync(path.join(repoPath, 'script/macos/setup-bettertouchtool.js'))).toBe(true);
    expect(bttSetup).toContain("Application('/Applications/BetterTouchTool.app')");
    expect(bttSetup).toContain('existingUuids.has(trigger.BTTUUID)');
    expect(bttSetup).not.toContain('delete_triggers');
    expect(bttSetup).toContain('CODEX-BTT-CMD-W');
    expect(bttSetup).toContain("BTTShortcutToSend: '55,13'");
    expect(bttSetup).toContain("const aerospace = '/opt/homebrew/bin/aerospace'");
    expect(bttSetup).toContain('workspace --wrap-around --no-stdin next');
    expect(bttSetup).toContain('workspace --wrap-around --no-stdin prev');
    expect(bttSetup).toContain('workspace-back-and-forth');
    expect(bttSetup).toContain('focus --boundaries all-monitors-outer-frame');
    expect(bttSetup).toContain('/usr/bin/open -a Raycast');
    expect(adr).toContain('The script adds missing `CODEX-BTT-*` triggers.');
    expect(adr).toContain('only its `BTTTerminalCommand` is updated');
    expect(adr).toContain('The script does not delete existing triggers');
    expect(adr).toContain('3 finger swipe down: send `Cmd+W`.');
    expect(adr).toContain('4 finger swipe left/right/up/down: AeroSpace focus movement across monitors.');
  });

  test('macOS native 3/4 finger swipes are disabled so BetterTouchTool owns those gestures', () => {
    const darwinHost = readRepoFile('nix/hosts/darwin/default.nix');
    const homeDefault = readRepoFile('nix/home/default.nix');
    const currentHost = readRepoFile('nix/home/trackpad-gestures.nix');
    const adr = readRepoFile('docs/adr/0017-manage-bettertouchtool-gestures.md');

    // nix-darwin の system.defaults.trackpad は内蔵・Bluetooth 両方の
    // トラックパッド domain に書く。2 のままだと標準のスペース切替・
    // Mission Control が BTT の AeroSpace ジェスチャーを食う。
    expect(darwinHost).toContain('trackpad = {');
    for (const key of [
      'TrackpadThreeFingerHorizSwipeGesture',
      'TrackpadThreeFingerVertSwipeGesture',
      'TrackpadFourFingerHorizSwipeGesture',
      'TrackpadFourFingerVertSwipeGesture',
    ]) {
      expect(darwinHost).toContain(`${key} = 0;`);
    }
    expect(darwinHost).toContain('showMissionControlGestureEnabled = false;');
    expect(darwinHost).toContain('showAppExposeGestureEnabled = false;');

    // 3本指タップと4本指ピンチは宣言しない（本人の設定のまま触らない）
    expect(darwinHost).not.toContain('TrackpadThreeFingerTapGesture');
    expect(darwinHost).not.toContain('TrackpadFourFingerPinchGesture');

    // -currentHost の NSGlobalDomain は nix-darwin で書けないため home-manager で宣言する
    expect(homeDefault).toContain('./trackpad-gestures.nix');
    expect(currentHost).toContain('targets.darwin.currentHostDefaults.NSGlobalDomain = {');
    for (const key of [
      'threeFingerHorizSwipeGesture',
      'threeFingerVertSwipeGesture',
      'fourFingerHorizSwipeGesture',
      'fourFingerVertSwipeGesture',
    ]) {
      expect(currentHost).toContain(`"com.apple.trackpad.${key}" = 0;`);
    }

    expect(adr).toContain('macOS native 3 and 4 finger swipe gestures are disabled');
  });
});
