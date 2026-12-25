"""Rebuild checked-in application icons with resvg-py 0.6.0."""

from pathlib import Path
import struct, resvg_py


def render(w):
    return resvg_py.svg_to_bytes(svg_path="assets/mark.svg", width=w, height=w)


pngs = {n: render(n) for n in [16, 32, 48, 64, 128, 256, 512, 1024]}
chunks = b""
for tag, n in [
    ("icp4", 16),
    ("icp5", 32),
    ("icp6", 64),
    ("ic07", 128),
    ("ic08", 256),
    ("ic09", 512),
    ("ic10", 1024),
    ("ic11", 32),
    ("ic12", 64),
    ("ic13", 256),
    ("ic14", 512),
]:
    chunks += struct.pack(">4sI", tag.encode(), len(pngs[n]) + 8) + pngs[n]
Path("assets/App.icns").write_bytes(
    struct.pack(">4sI", b"icns", len(chunks) + 8) + chunks
)
sizes = [16, 32, 48, 64, 128, 256]
header = struct.pack("<HHH", 0, 1, len(sizes))
data = b""
for w in sizes:
    header += struct.pack(
        "<BBBBHHII",
        w % 256,
        w % 256,
        0,
        0,
        1,
        32,
        len(pngs[w]),
        6 + 16 * len(sizes) + len(data),
    )
    data += pngs[w]
Path("assets/App.ico").write_bytes(header + data)
