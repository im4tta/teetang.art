"""Where Cambodia's traffic signals and marked crossings really are, for the 3D town of /shop.

Source: OpenStreetMap contributors (ODbL), taken from Overture Maps' monthly release,
https://docs.overturemaps.org/attribution/
Run it again with a newer release to pick up what mappers have added since.

    pip install pyarrow shapely
    python scripts/generate-signals.py 2026-12-16.0
"""

import json
import pathlib
import sys

import pyarrow.dataset as ds
import pyarrow.fs as fs
import shapely

OUT = pathlib.Path(__file__).parent.parent / "public" / "signals.json"
# West, south, east and north of the country.
BOX = (102.3, 9.9, 107.7, 14.7)
MARKED = {"uncontrolled", "marked", "zebra", "traffic_signals"}
field = ds.field


def table(release, kind):
    store = fs.S3FileSystem(anonymous=True, region="us-west-2")
    return ds.dataset(
        f"overturemaps-us-west-2/release/{release}/{kind}/", filesystem=store, format="parquet"
    )


def painted(tags):
    """Only crossings that somebody has said are marked on the road."""
    if tags.get("crossing:markings") == "no" or tags.get("crossing") == "unmarked":
        return False
    return "crossing:markings" in tags or tags.get("crossing") in MARKED or "crossing_ref" in tags


def main(release):
    country = table(release, "theme=divisions/type=division_area").to_table(
        filter=(field("country") == "KH") & (field("subtype") == "country"), columns=["geometry"]
    )
    land = shapely.unary_union([shapely.from_wkb(g) for g in country["geometry"].to_pylist()])
    shapely.prepare(land)
    west, south, east, north = BOX
    rows = table(release, "theme=base/type=infrastructure").to_table(
        filter=(field("bbox", "xmin") > west)
        & (field("bbox", "xmax") < east)
        & (field("bbox", "ymin") > south)
        & (field("bbox", "ymax") < north)
        & field("class").isin(["traffic_signals", "crossing"]),
        columns=["class", "geometry", "source_tags"],
    )
    found = {"signals": [], "crossings": []}
    for row in rows.to_pylist():
        spot = shapely.from_wkb(row["geometry"])
        if spot.geom_type != "Point" or not land.contains(spot):
            continue
        at = [round(spot.x, 6), round(spot.y, 6)]
        if row["class"] == "traffic_signals":
            found["signals"].append(at)
        elif painted(dict(row["source_tags"] or [])):
            found["crossings"].append(at)
    for spots in found.values():
        spots.sort()
    credit = "OpenStreetMap contributors, ODbL, https://www.openstreetmap.org/copyright"
    OUT.write_text(json.dumps({"source": credit, "release": release, **found}, separators=(",", ":")) + "\n")
    print({name: len(spots) for name, spots in found.items()}, OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main(sys.argv[1])
