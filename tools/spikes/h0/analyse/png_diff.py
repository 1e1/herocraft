"""Différence de pixels entre deux PNG RGB/RGBA 8 bits (stdlib seule). Usage : python3 -I png_diff.py a.png b.png"""
import sys, zlib, struct

def read_png(path):
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    i, idat, w = 8, b'', None
    while i < len(data):
        n, typ = struct.unpack('>I4s', data[i:i + 8]); chunk = data[i + 8:i + 8 + n]; i += 12 + n
        if typ == b'IHDR': w, h, depth, ctype = struct.unpack('>IIBB', chunk[:10])
        elif typ == b'IDAT': idat += chunk
    bpp = {2: 3, 6: 4}[ctype]; raw = zlib.decompress(idat); stride = w * bpp
    out, prev, p = bytearray(), bytearray(stride), 0
    for _ in range(h):
        f = raw[p]; line = bytearray(raw[p + 1:p + 1 + stride]); p += 1 + stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0; b = prev[x]; c = prev[x - bpp] if x >= bpp else 0
            if f == 1: line[x] = (line[x] + a) & 255
            elif f == 2: line[x] = (line[x] + b) & 255
            elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out += line; prev = line
    return w, h, bpp, out

w1, h1, b1, A = read_png(sys.argv[1]); w2, h2, b2, B = read_png(sys.argv[2])
assert (w1, h1) == (w2, h2)
diff = big = 0; tot = w1 * h1; bx = [w1, h1, -1, -1]
for k in range(tot):
    d = max(abs(A[k * b1 + c] - B[k * b2 + c]) for c in range(3))
    if d > 0: diff += 1
    if d > 16:
        big += 1; x, y = k % w1, k // w1; bx = [min(bx[0], x), min(bx[1], y), max(bx[2], x), max(bx[3], y)]
print(f'{w1}x{h1} pixels différents: {diff} ({100*diff/tot:.3f} %), écart > 16/255: {big} ({100*big/tot:.3f} %), boîte des écarts > 16 : {bx}')
