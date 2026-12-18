"""P2 — lecture de PNG RGB/RGBA 8 bits (stdlib seule) : échantillons de pixels et différence entre deux images.
Usage : python3 -I png-probe.py sample a.png x,y [x,y …]
        python3 -I png-probe.py diff a.png b.png [x0,y0,x1,y1]"""
import sys, zlib, struct

def read_png(path):
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    i, idat = 8, b''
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

if sys.argv[1] == 'sample':
    w, h, bpp, px = read_png(sys.argv[2])
    for a in sys.argv[3:]:
        x, y = map(int, a.split(',')); k = (y * w + x) * bpp
        print(a, tuple(px[k:k + 3]))
else:
    w1, h1, b1, A = read_png(sys.argv[2]); w2, h2, b2, B = read_png(sys.argv[3])
    assert (w1, h1) == (w2, h2)
    x0, y0, x1, y1 = map(int, sys.argv[4].split(',')) if len(sys.argv) > 4 else (0, 0, w1, h1)
    diff = big = 0; tot = 0; bx = [w1, h1, -1, -1]
    for y in range(y0, y1):
        for x in range(x0, x1):
            k = y * w1 + x; tot += 1
            d = max(abs(A[k * b1 + c] - B[k * b2 + c]) for c in range(3))
            if d > 0: diff += 1
            if d > 16: big += 1; bx = [min(bx[0], x), min(bx[1], y), max(bx[2], x), max(bx[3], y)]
    print(f'zone {x1-x0}x{y1-y0} : pixels différents {diff} ({100*diff/tot:.2f} %), écart > 16/255 : {big} ({100*big/tot:.2f} %), boîte des écarts > 16 : {bx}')
