"""Run this once to generate the extension icons: python generate_icons.py"""
import os
import struct
import zlib

def png(width, height, pixels_rgba):
    def chunk(name, data):
        c = struct.pack('>I', len(data)) + name + data
        return c + struct.pack('>I', zlib.crc32(name + data) & 0xffffffff)

    raw = b''
    for y in range(height):
        raw += b'\x00'
        for x in range(width):
            raw += bytes(pixels_rgba[y][x])

    return (
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
        + chunk(b'IDAT', zlib.compress(raw, 9))
        + chunk(b'IEND', b'')
    )

def make_icon(size):
    bg = (43, 108, 176)          # Wikipedia blue
    letter = (255, 255, 255)     # White W

    pixels = [[(list(bg) + [255]) for _ in range(size)] for _ in range(size)]

    # Draw a simple W shape using line segments
    m = max(2, size // 6)
    pts = [
        (m,         m),
        (m + (size - 2*m) // 4,  size - m),
        (size // 2,              size // 2 + m // 2),
        (size - m - (size - 2*m) // 4, size - m),
        (size - m,  m),
    ]

    lw = max(1, size // 10)

    def draw_line(x0, y0, x1, y1):
        dx, dy = x1 - x0, y1 - y0
        steps = max(abs(dx), abs(dy))
        if steps == 0:
            return
        for i in range(steps + 1):
            x = round(x0 + dx * i / steps)
            y = round(y0 + dy * i / steps)
            for ox in range(-lw // 2, lw // 2 + 1):
                for oy in range(-lw // 2, lw // 2 + 1):
                    nx, ny = x + ox, y + oy
                    if 0 <= nx < size and 0 <= ny < size:
                        pixels[ny][nx] = list(letter) + [255]

    for i in range(len(pts) - 1):
        draw_line(pts[i][0], pts[i][1], pts[i+1][0], pts[i+1][1])

    return png(size, size, pixels)

os.makedirs('icons', exist_ok=True)
for sz in [16, 48, 128]:
    data = make_icon(sz)
    path = f'icons/icon{sz}.png'
    with open(path, 'wb') as f:
        f.write(data)
    print(f'Created {path}')

print('Done. Icons ready.')
