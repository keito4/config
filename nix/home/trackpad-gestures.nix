_:

{
  # macOS 標準の3本・4本指スワイプの -currentHost 側の値。
  # システム設定はトラックパッド domain（nix/hosts/darwin/default.nix の
  # system.defaults.trackpad）とあわせてここも読み書きするため、両方を 0 にそろえて
  # BetterTouchTool のジェスチャーと競合させない（ADR 0017）。
  # nix-darwin には -currentHost を書く手段がないので home-manager で宣言する。
  # `defaults -currentHost import` は既存キーを残したままマージする。
  targets.darwin.currentHostDefaults.NSGlobalDomain = {
    "com.apple.trackpad.threeFingerHorizSwipeGesture" = 0;
    "com.apple.trackpad.threeFingerVertSwipeGesture" = 0;
    "com.apple.trackpad.fourFingerHorizSwipeGesture" = 0;
    "com.apple.trackpad.fourFingerVertSwipeGesture" = 0;
  };
}
