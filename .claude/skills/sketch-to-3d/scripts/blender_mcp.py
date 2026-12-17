"""Local stdio MCP server. Restrict imports and new render folders to one output directory."""

import os
import subprocess
import sys
from pathlib import Path

from mcp.server.fastmcp import FastMCP

server = FastMCP("Sketch-to-3D Blender")


@server.tool()
def render_house(
    glb: str,
    output_folder: str,
    latitude: float,
    north: float,
    solar_hour: float = 10,
    december: bool = True,
    exchange: bool = False,
    samples: int = 16,
    interior: str | None = None,
    gpu: bool = False,
    large: bool = False,
) -> list[str]:
    """Render a GLB with Blender Cycles, save an animated .blend, optionally export FBX and USD.
    The GLB and interior JSON are filenames beside the configured directory; the output folder may be any new folder. North is clockwise from plan up.
    """
    root = Path(os.environ["SKETCH_RENDER_ROOT"]).resolve(strict=True)
    source = (root / glb).resolve(strict=True)
    out = (root / output_folder).resolve()
    if source.parent != root or source.suffix.lower() != ".glb":
        raise ValueError("Use a GLB file directly under the render root")
    if out.exists():
        raise ValueError("Choose a new output folder: " + str(out))
    if not (
        -90 <= latitude <= 90
        and -360 <= north <= 360
        and 0 <= solar_hour <= 24
        and 1 <= samples <= 256
    ):
        raise ValueError("Invalid latitude, north, solar time or sample count")
    details = ""
    if interior:
        candidate = (root / interior).resolve(strict=True)
        if candidate.parent != root or candidate.suffix.lower() != ".json":
            raise ValueError("Interior JSON must be in the render root")
        details = str(candidate)
    out.mkdir(parents=True)
    with (out / "render.log").open("w", encoding="utf8") as log:
        process = subprocess.run(
            [
                sys.executable,
                "-u",
                str(Path(__file__).with_name("blender_scene.py")),
                str(source),
                str(out),
                str(latitude),
                str(north),
                str(solar_hour),
                str(355 if december else 172),
                str(samples),
                str(int(exchange)),
                details,
                *(["--gpu"] if gpu else []),
                *(["--large"] if large else []),
            ],
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            timeout=900,
            check=False,
        )
    expected = ["house.blend", "view.png"] + (["house.fbx", "house.usdc"] if exchange else [])
    if process.returncode or any(
        not (out / f).is_file() or not (out / f).stat().st_size for f in expected
    ):
        raise RuntimeError(f"Blender failed. See {out / 'render.log'}")
    return [str(out / f) for f in expected] + [str(f) for f in sorted(out.glob("room-*.png"))]


if __name__ == "__main__":
    server.run(transport="stdio")
