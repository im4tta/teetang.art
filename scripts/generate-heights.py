"""Building heights for the 3D town of /shop, one small file per zoom-14 map tile.

Source: Google Open Buildings 2.5D Temporal, 2023 (CC BY 4.0),
https://sites.research.google/gr/open-buildings/temporal/
Each file is gzip: 256 x 256 bytes from north to south, metres, 0 where nothing is built.

    pip install rasterio numpy
    python scripts/generate-heights.py
"""

import gzip
import json
import math
import pathlib
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject, transform_bounds
from rasterio.windows import bounds as window_bounds
from rasterio.windows import from_bounds as window_from

ZOOM = 14
STORE = "https://storage.googleapis.com/open-buildings-temporal-data/v1"
OUT = pathlib.Path(__file__).parent.parent / "public" / "heights"
UTM = "EPSG:32648"
EDGE = 20037508.342789244
# West, south, east and north.
TOWNS = {
    "Phnom Penh": (104.80, 11.48, 104.99, 11.69),
    "Ta Khmau": (104.92, 11.44, 104.97, 11.48),
    "Siem Reap and Angkor": (103.82, 13.32, 103.90, 13.46),
    "Sihanoukville": (103.48, 10.57, 103.58, 10.68),
    "Kampot": (104.15, 10.58, 104.21, 10.63),
    "Kep": (104.28, 10.47, 104.33, 10.50),
    "Battambang": (103.16, 13.06, 103.24, 13.13),
    "Kampong Cham": (105.43, 11.97, 105.49, 12.02),
    "Poipet": (102.55, 13.64, 102.60, 13.67),
}


def sources():
    found = []
    for cell in ("31", "37"):
        with urllib.request.urlopen(f"{STORE}/manifests/{cell}_EPSG_32648_2023_06_30.json") as answer:
            manifest = json.load(answer)
        prefix = manifest["uriPrefix"].replace("gs://", "/vsicurl/https://storage.googleapis.com/")
        for source in (s for tiles in manifest["tilesets"] for s in tiles["sources"]):
            at, size = source["affineTransform"], source["dimensions"]
            west, north = at["translateX"], at["translateY"]
            east, south = west + size["width"] * 0.5, north - size["height"] * 0.5
            found.append((prefix + source["uris"][0], (west, south, east, north)))
    return found


def tile_at(lon, lat):
    n = 2**ZOOM
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
    return int((lon + 180) / 360 * n), int(y * n)


def measure(tile, files, size=512):
    """Heights and how surely something is built, `size` pixels across."""
    x, y = tile
    step = 2 * EDGE / 2**ZOOM
    box = (-EDGE + x * step, EDGE - (y + 1) * step, -EDGE + (x + 1) * step, EDGE - y * step)
    west, south, east, north = transform_bounds("EPSG:3857", UTM, *box)
    out = np.zeros((2, size, size), np.float32)
    for path, (w, s, e, n) in files:
        if e <= west or w >= east or n <= south or s >= north:
            continue
        with rasterio.open(path) as image:
            bands = [image.descriptions.index(f"building_{name}") + 1 for name in ("height", "presence")]
            part = (max(w, west), max(s, south), min(e, east), min(n, north))
            window = window_from(*part, image.transform).round_offsets().round_lengths()
            shape = (2, max(1, int(window.height // 4)), max(1, int(window.width // 4)))
            data = image.read(bands, window=window, out_shape=shape, resampling=Resampling.average)
            piece = np.zeros_like(out)
            reproject(
                np.nan_to_num(data.astype(np.float32)),
                piece,
                src_transform=from_bounds(*window_bounds(window, image.transform), shape[2], shape[1]),
                src_crs=UTM,
                dst_transform=from_bounds(*box, size, size),
                dst_crs="EPSG:3857",
                resampling=Resampling.bilinear,
            )
            out = np.maximum(out, piece)
    return out


def write(tile, files):
    high, sure = measure(tile, files)
    built = sure > 0.45
    if built.mean() < 0.004:
        return 0

    def four(values):
        return values.reshape(256, 2, 256, 2).sum((1, 3))

    count = four(built.astype(float))
    metres = four(high * built) / np.maximum(count, 1)
    data = np.where(count > 0, np.clip(np.round(metres), 1, 255), 0).astype(np.uint8)
    packed = gzip.compress(data.tobytes(), 9, mtime=0)
    (OUT / f"{tile[0]}-{tile[1]}.bin").write_bytes(packed)
    return len(packed)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    every = set()
    for west, south, east, north in TOWNS.values():
        (x0, y0), (x1, y1) = tile_at(west, north), tile_at(east, south)
        every |= {(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}
    files = sources()
    with ThreadPoolExecutor(8) as pool:
        sizes = list(pool.map(lambda tile: write(tile, files), sorted(every)))
    print(f"{sum(map(bool, sizes))} of {len(every)} tiles, {sum(sizes) / 1e6:.1f} MB")
