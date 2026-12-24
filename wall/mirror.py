"""Input on a mirrored monitor: which point of the real view was pressed, and
the press, move and release that go there. No GTK here, so it can be tested."""


def cover_source_point(x, y, mirror_size, source_size):
    """The mirror shows the source scaled to cover it, centred and cut off at the
    edges (Gtk.ContentFit.COVER). Returns the source point under (x, y)."""
    (mw, mh), (sw, sh) = mirror_size, source_size
    if min(mw, mh, sw, sh) <= 0:
        return None
    scale = max(mw / sw, mh / sh)
    return (x - (mw - sw * scale) / 2) / scale, (y - (mh - sh * scale) / 2) / scale


class MirrorPointer:
    """Forwards one press at a time; send(type, x, y) gets source coordinates."""

    def __init__(self, send, to_source):
        self.send = send
        self.to_source = to_source
        self.last = None  # source point of the running press

    def press(self, x, y):
        self.last = self.to_source(x, y)
        if self.last:
            self.send("down", *self.last)

    def move(self, x, y):
        if self.last:
            self.last = self.to_source(x, y) or self.last
            self.send("move", *self.last)

    def release(self, x, y):
        if self.last:
            self.send("up", *(self.to_source(x, y) or self.last))
            self.last = None

    def cancel(self):
        if self.last:
            self.send("cancel", *self.last)
            self.last = None
