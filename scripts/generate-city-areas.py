"""Outlines of Cambodia's districts and communes for City Layers, one file per province.

    pip install pyarrow requests shapely
    python scripts/generate-city-areas.py ../metabot/webapp/public/data

Names, codes and the list itself come from the Public Data Bot (im4tta/metabot).
Its outlines are drawn for a map of the whole country, so districts, and the
communes that have one, take the detailed OpenStreetMap outline of the same place
from Overture Maps (ODbL). The other communes keep the bot's outline, fitted to
the true edge of their district.
"""
import io
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from multiprocessing import get_context
from pathlib import Path

import pyarrow.parquet as pq
import requests
import shapely
from shapely import wkb
from shapely.geometry import MultiPoint, Polygon
from shapely.ops import unary_union

SOURCE = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / "public/borders/KH-areas"
BUCKET = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"
WEST, SOUTH, EAST, NORTH = 102, 9.5, 108, 15
SAME_PLACE = 0.75  # overlap of two outlines, as a share of both together
session = requests.Session()


class Remote(io.RawIOBase):
    """A file read by ranges."""

    def __init__(self, url):
        self.url, self.at = url, 0
        self.size = int(session.head(url).headers["Content-Length"])

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, offset, whence=0):
        self.at = offset + (0, self.at, self.size)[whence]
        return self.at

    def read(self, count=-1):
        end = self.size if count < 0 else min(self.size, self.at + count)
        if end <= self.at:
            return b""
        answer = session.get(self.url, headers={"Range": f"bytes={self.at}-{end - 1}"})
        answer.raise_for_status()
        self.at += len(answer.content)
        return answer.content


def overture_areas():
    listing = session.get(BUCKET + "?list-type=2&prefix=release/&delimiter=/").text
    release = sorted(re.findall(r"<Prefix>(release/\d[^<]+)</Prefix>", listing))[-1]
    prefix = f"{release}theme=divisions/type=division_area/"
    keys = re.findall(
        r"<Key>([^<]+parquet)</Key>", session.get(f"{BUCKET}?list-type=2&prefix={prefix}").text
    )

    def read(key):
        file = pq.ParquetFile(Remote(BUCKET + key), pre_buffer=False)
        meta = file.metadata
        column = {meta.schema.column(k).path: k for k in range(meta.num_columns)}
        rows = []
        for group in range(meta.num_row_groups):
            edge = {
                side: meta.row_group(group).column(column[f"bbox.{side}"]).statistics
                for side in ("xmin", "xmax", "ymin", "ymax")
            }
            if (
                edge["xmin"].min > EAST
                or edge["xmax"].max < WEST
                or edge["ymin"].min > NORTH
                or edge["ymax"].max < SOUTH
            ):
                continue
            country = file.read_row_group(group, columns=["country"])["country"].to_pylist()
            keep = [k for k, code in enumerate(country) if code == "KH"]
            if keep:
                table = file.read_row_group(group, columns=["subtype", "class", "names", "geometry"])
                rows += table.take(keep).to_pylist()
        return rows

    with ThreadPoolExecutor(4) as pool:
        rows = [row for part in pool.map(read, keys) for row in part]
    return [
        {
            "level": row["subtype"],
            "names": [row["names"]["primary"], *dict(row["names"]["common"] or []).values()],
            "shape": wkb.loads(row["geometry"]).buffer(0),
        }
        for row in rows
        if row["class"] == "land"
    ]


def read(name):
    return json.loads((SOURCE / name).read_text("utf8"))


proj = read("meta.json")["proj"]


def outline(path):
    """The bot's map units back to longitude and latitude."""
    parts = []
    for part in path.split("M")[1:]:
        n = [float(x) for x in re.findall(r"-?\d+\.?\d*", part)]
        ring = [
            (proj["minx"] + n[k] / (proj["kx"] * proj["K"]), proj["maxy"] - n[k + 1] / proj["K"])
            for k in range(0, len(n), 2)
        ]
        if len(ring) > 2:
            parts.append(Polygon(ring).buffer(0))
    return unary_union(parts)


def plain(name):
    """A name without its title, spaces and spelling variants."""
    name = re.sub(r"^(ឃុំ|សង្កាត់|ខណ្ឌ|ស្រុក|ក្រុង)", "", name.strip().lower())
    return re.sub(r"[\s\u200b'’-]", "", name).replace("ដ", "ត")


def overlap(a, b):
    both = a.intersection(b).area
    return both / (a.area + b.area - both)


def twin(record, shape, areas):
    """The same place among Overture's areas: much the same ground, and the same name."""
    names = {plain(record["en"]), plain(record["km"])}
    found = [
        (overlap(area["shape"], shape), area["shape"])
        for area in areas
        if area["shape"].intersects(shape) and names & {plain(n) for n in area["names"]}
    ]
    best = max(found, key=lambda pair: pair[0], default=(0, None))
    return best[1] if best[0] >= SAME_PLACE else None


def polygons(shape):
    parts = getattr(shape, "geoms", [shape])
    return [part for part in parts if part.geom_type == "Polygon"]


def neat(shape):
    """On a grid of about a centimetre, which keeps the overlays from tripping over slivers."""
    return shapely.set_precision(shape.buffer(0), 1e-7)


def fitted(district, communes, exact):
    """Communes filled out to their district's edge: each strip goes to the nearest one."""
    taken = unary_union([shape for code, shape in communes.items() if code in exact])
    rough = {
        code: shape.intersection(district).difference(taken)
        for code, shape in communes.items()
        if code not in exact
    }
    rough = {code: shape for code, shape in rough.items() if not shape.is_empty}
    gap = neat(district.difference(unary_union([taken, *rough.values()])))
    if gap.is_empty or not rough:
        return rough
    # Close enough together for smooth lines between neighbours, however big the district.
    apart = district.area**0.5 / 120
    owner, points = [], []
    for code, shape in rough.items():
        for part in polygons(shape):
            line = shapely.segmentize(part.exterior, apart)
            for point in line.coords[:-1]:
                owner.append(code)
                points.append(point)
    shapely.prepare(gap)
    cells = shapely.voronoi_polygons(MultiPoint(points), extend_to=district).geoms
    tree = shapely.STRtree(shapely.points(points))
    pieces = {code: [shape] for code, shape in rough.items()}
    for cell in cells:
        if not gap.intersects(cell):
            continue
        strip = neat(cell).intersection(gap)
        inside = tree.query(cell, predicate="intersects")
        if len(inside):
            pieces[owner[inside[0]]].append(strip.buffer(1e-7))
    return {code: unary_union(parts) for code, parts in pieces.items()}


def encode(points):
    """Google's polyline format, 5 decimals."""
    text, last = "", [0, 0]
    for point in points:
        for axis in (0, 1):
            value = round(point[axis] * 1e5)
            delta = value - last[axis]
            last[axis] = value
            delta = ~(delta << 1) if delta < 0 else delta << 1
            while delta >= 0x20:
                text += chr((0x20 | (delta & 0x1F)) + 63)
                delta >>= 5
            text += chr(delta + 63)
    return text


def rings(shape):
    """Rings within five metres of the true line; crumbs are left out."""
    simple = shape.simplify(0.00005)
    parts = [part for part in polygons(simple) if part.area > simple.area * 0.002]
    out = []
    for part in parts:
        out.append(encode(part.exterior.coords))
        out += [encode(hole.coords) for hole in part.interiors if Polygon(hole).area > 1e-7]
    return out


areas = overture_areas()
districts = read("adm2.json")
communes = read("adm3.json")
# Names missing there are in the postal list, under newer codes in the same province.
postal = read("postal.json")
khmer = {}
for code, en, km in [
    *((code, en, km) for code, (en, km, *_) in postal["d"].items()),
    *((code, en, km) for code, en, km, *_ in postal["c"]),
]:
    khmer.setdefault((len(code), int(code[:2]), en), set()).add(km)
for length, records in ((4, districts), (6, communes)):
    for record in records:
        if not record.get("km"):
            known = khmer.get((length, record["prov"], record["en"]), set())
            record["km"] = known.pop() if len(known) == 1 else record["en"]
counties = [area for area in areas if area["level"] == "county"]
smaller = [area for area in areas if area["level"] not in ("county", "region", "country")]


def one_district(record):
    rough = outline(record["d"])
    exact = twin(record, rough, counties)
    edge = exact if exact is not None else rough
    code = f"KH-{record['code'][2:]}"
    own = sorted((c for c in communes if c["dpc"] == record["code"]), key=lambda c: c["en"])
    shapes = {c["code"]: outline(c["d"]) for c in own}
    known = {c["code"]: twin(c, shapes[c["code"]], smaller) for c in own}
    known = {key: shape for key, shape in known.items() if shape is not None}
    shapes.update(known)
    shapes.update(fitted(edge, shapes, known))
    return (
        [code, record["en"], record["km"], int(exact is not None), rings(edge)],
        [
            [f"KH-{c['code'][2:]}", code, c["en"], c["km"], int(c["code"] in known), rings(shapes[c["code"]])]
            for c in own
        ],
    )


files = {}
districts.sort(key=lambda d: d["en"])
with ProcessPoolExecutor(mp_context=get_context("fork")) as pool:
    for record, (district, own) in zip(districts, pool.map(one_district, districts)):
        file = files.setdefault(record["prov"], {"districts": [], "communes": []})
        file["districts"].append(district)
        file["communes"] += own
count = [sum(row[-2] for file in files.values() for row in file[key]) for key in ("districts", "communes")]

OUT.mkdir(parents=True, exist_ok=True)
for province, file in files.items():
    text = json.dumps(file, ensure_ascii=False, separators=(",", ":"))
    (OUT / f"{province}.json").write_text(text, "utf8")
print(
    f"{len(districts)} districts ({count[0]} detailed), {len(communes)} communes ({count[1]} detailed), "
    f"{sum(c['km'] == c['en'] for c in communes)} without a Khmer name, "
    f"{sum(f.stat().st_size for f in OUT.glob('*.json')) // 1024} kB in {len(files)} files"
)
