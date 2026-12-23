"""The wallpaper host's config.toml. No GTK here, so it can be tested."""
import re
import sys
import tomllib

KNOWN_CONFIG_KEYS = {"schema", "wall"}
MODEL_RE = re.compile(r"^[a-z0-9_]+$")


def load_config(cli_outputs, path):
    """Load configuration from config.toml and CLI arguments.
    Returns (outputs, model, mirror, pause_mode, fps), with the defaults when there
    is no file or it cannot be read. Unknown config keys are reported, not dropped (SPEC §4.4)."""
    outputs = cli_outputs
    model = None
    mirror = False
    pause_mode = "fullscreen"
    fps = 60
    defaults = (outputs, model, mirror, pause_mode, fps)
    if not path.exists():
        return defaults
    try:
        with open(path, "rb") as f:
            config = tomllib.load(f)
    except Exception as err:
        print(f"[wall] error reading config {path}: {err}", file=sys.stderr)
        return defaults

    for key in sorted(set(config) - KNOWN_CONFIG_KEYS):
        print(f"[wall] unknown config key ignored: {key}", file=sys.stderr)

    wall = config.get("wall", {})
    if outputs is None:
        outputs = wall.get("outputs")

    raw_model = wall.get("model")
    if raw_model is not None:
        if isinstance(raw_model, str) and MODEL_RE.match(raw_model):
            model = raw_model
        else:
            print(f"[wall] invalid model name in config: {raw_model!r}", file=sys.stderr)

    raw_mirror = wall.get("mirror")
    if raw_mirror is not None:
        if isinstance(raw_mirror, bool):
            mirror = raw_mirror
        else:
            print(f"[wall] invalid mirror value in config: {raw_mirror!r}", file=sys.stderr)

    raw_pause_mode = wall.get("pause_mode")
    if raw_pause_mode in ("fullscreen", "never", "off", "covered", "always"):
        pause_mode = raw_pause_mode

    raw_fps = wall.get("fps")
    if raw_fps in (30, 60):
        fps = raw_fps
    elif isinstance(raw_fps, str) and raw_fps.isdigit() and int(raw_fps) in (30, 60):
        fps = int(raw_fps)

    return outputs, model, mirror, pause_mode, fps
