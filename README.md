# mizu-l2d

Live2D characters as your desktop wallpaper on Wayland. They follow the pointer, answer clicks, and pause behind fullscreen windows.

![A Live2D character as the wallpaper of a niri desktop](docs/screenshots/showcase-hero.png)

**[Showcase site](https://ateliermizumi.github.io/mizu-l2d/)** · [Specification](SPECIFICATION.md) · [Tiếng Việt](README.vi.md) · [![CI](https://github.com/AtelierMizumi/mizu-l2d/actions/workflows/ci.yml/badge.svg)](https://github.com/AtelierMizumi/mizu-l2d/actions/workflows/ci.yml)

<details>
<summary>Watch it move (video)</summary>

https://github.com/user-attachments/assets/b070eecb-941b-4eb0-bc86-1fac5ce8fecc

</details>

## What it does

- **Follows the game's own interaction rules.** Taps, holds, drags and pose changes are ported from how Azur Lane handles them, so most hints lead to a real reaction. The rules are in [docs/GAME-LOGIC.md](docs/GAME-LOGIC.md), and the zones that still don't answer are listed in [STATUS.md](STATUS.md).
- **Renders once for two monitors.** The second screen mirrors the first instead of starting another web process. On the author's machine that took memory from about 970 MB to 342 MB.
- **Rests when covered.** It listens to niri's event stream and pauses behind fullscreen windows. The pause and cover modes can be changed.
- **Colours the desktop.** Together with the [Mizu dotfiles](https://github.com/AtelierMizumi/dotfiles), the character's textures set the shell's palette.
- **Survives monitor changes.** Plugging or unplugging a display picks a new main screen by itself.

## Install

You need a wlr-layer-shell compositor; it is developed and used on niri. On Arch Linux:

```sh
sudo pacman -S --needed gtk4 gtk4-layer-shell webkitgtk-6.0 python-gobject
git clone https://github.com/AtelierMizumi/mizu-l2d
cd mizu-l2d
./scripts/fetch-web-deps.sh
```

Two things are not in this repository and you have to supply them:

1. **Live2D Cubism Core**, which is proprietary. Put your copy at `web/vendor/live2dcubismcore.min.js`.
2. **Models.** Characters and dialogue belong to their owners and are never committed here.

Then start it:

```sh
python3 wall/mizu-l2d-wall.py
```

## Control it

```sh
python3 wall/mizu-l2d-ctl.py status             # model, memory, paused or not
python3 wall/mizu-l2d-ctl.py model gaoxiong_7   # change character
python3 wall/mizu-l2d-ctl.py camera zoom 1.2    # move closer
python3 wall/mizu-l2d-ctl.py pause              # and resume; --help lists the rest
```

A systemd user unit is in [`systemd/`](systemd). The socket protocol and every setting are in the [specification](SPECIFICATION.md).

## Status

Beta, in daily use on one Arch Linux laptop with niri. Spine models are not supported. What is verified and what is not is tracked in [STATUS.md](STATUS.md).

## License

The code is [MIT](LICENSE). `pixi.js` and `pixi-live2d-display` are MIT too ([sources](web/vendor/SOURCES.md)). Cubism Core belongs to Live2D Inc., and character content to its publishers (for example Manjuu and Yostar). This is an unofficial fan project.
