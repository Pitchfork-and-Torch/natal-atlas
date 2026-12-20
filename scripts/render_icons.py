#!/usr/bin/env python3
"""Render the favicon family from the same geometry as public/favicon.svg.

Standard library only. Edges are anti-aliased from exact distances, so every
size is crisp. Run from the repo root: python scripts/render_icons.py
"""
from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

PUBLIC = Path(__file__).resolve().parents[1] / "public"

INK = (0x17, 0x15, 0x12)
GOLD = (0xD4, 0xA0, 0x17)

# Geometry in the 32 unit space of favicon.svg.
CENTER = 16.0
RING_R = 11.0
RING_W = 1.5
DOT_R = 3.0
TICK_W = 1.2
TICKS = (
    ((16.0, 5.0), (16.0, 8.0)),
    ((16.0, 24.0), (16.0, 27.0)),
    ((5.0, 16.0), (8.0, 16.0)),
    ((24.0, 16.0), (27.0, 16.0)),
)


def capsule(px: float, py: float, a: tuple[float, float], b: tuple[float, float], radius: float) -> float:
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy)) - radius


def distance(x: float, y: float, weight: float) -> float:
    """Signed distance to the gold mark. Negative is inside."""
    r = math.hypot(x - CENTER, y - CENTER)
    d = abs(r - RING_R) - RING_W * weight / 2
    d = min(d, r - DOT_R)
    for a, b in TICKS:
        d = min(d, capsule(x, y, a, b, TICK_W * weight / 2))
    return d


def render(size: int, scale: float = 1.0, weight: float = 1.0) -> bytes:
    """Return RGB rows. `scale` shrinks the mark around the center, `weight` thickens strokes."""
    unit = size / 32.0 * scale
    rows = bytearray()
    for j in range(size):
        rows.append(0)
        for i in range(size):
            x = CENTER + (i + 0.5 - size / 2) / unit
            y = CENTER + (j + 0.5 - size / 2) / unit
            cover = max(0.0, min(1.0, 0.5 - distance(x, y, weight) * unit))
            for ink, gold in zip(INK, GOLD):
                rows.append(round(ink + (gold - ink) * cover))
    return bytes(rows)


def png(size: int, rows: bytes) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    head = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def ico(images: list[tuple[int, bytes]]) -> bytes:
    out = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    for size, data in images:
        out += struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 24, len(data), offset)
        offset += len(data)
    return out + b"".join(data for _, data in images)


def main() -> int:
    plain = {
        "favicon-32.png": 32,
        "apple-touch-icon.png": 180,
        "icon-192.png": 192,
        "icon-512.png": 512,
    }
    for name, size in plain.items():
        (PUBLIC / name).write_bytes(png(size, render(size, weight=1.35 if size <= 32 else 1.0)))
    # Maskable: keep the whole mark inside the safe circle that launchers crop to.
    (PUBLIC / "icon-maskable-512.png").write_bytes(png(512, render(512, scale=0.82)))
    (PUBLIC / "favicon.ico").write_bytes(
        ico([(size, png(size, render(size, weight=1.6 if size == 16 else 1.35))) for size in (16, 32, 48)])
    )
    print("wrote", ", ".join([*plain, "icon-maskable-512.png", "favicon.ico"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
