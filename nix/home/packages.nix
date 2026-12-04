{ pkgs, ... }:

{
  home.packages = with pkgs; [
    # === Development Tools ===
    git
    gh
    ghq
    deno
    (pkgs.callPackage ./nodejs-security.nix { })
    openjdk
    # private-config のホスト側スクリプト（agent-deck/install-codex-profile.py・worklog/install_hooks.py 等）が
    # tomllib（Python 3.11+）を使う。macOS 標準の /usr/bin/python3 は 3.9 で動かないため Nix で入れる
    python3
    pipenv
    uv
    gcc

    # === Cloud & DevOps ===
    awscli2
    aws-sam-cli
    azure-cli
    google-cloud-sdk
    kubernetes-helm
    sops
    terraform
    certbot
    nginx

    # === Database & Backend ===
    postgresql_14
    freetds

    # === Utilities ===
    coreutils
    fzf
    peco
    tig
    tree
    trash-cli
    translate-shell
    socat
    inetutils # telnet
    p7zip
    gawk
    gnupg
    terminal-notifier
    zsh-completions

    # === Media & Graphics ===
    ffmpeg
    imagemagick
    graphviz
    poppler

    # === Fun & Misc ===
    cowsay
    figlet
    toilet
    sl

    # === Editors ===
    emacs

    # === Libraries (needed for builds) ===
    openblas
    llvm
  ];

  # fzf integration
  programs.fzf = {
    enable = true;
    enableZshIntegration = true;
  };

  programs.jq.enable = true;
}
