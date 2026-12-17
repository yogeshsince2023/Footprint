"""One-shot MCP client for local Blender previews, without editing global MCP settings."""

import argparse
import asyncio
import os
import sys
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("glb", type=Path)
    parser.add_argument("output_folder")
    parser.add_argument("--lat", type=float, required=True)
    parser.add_argument("--north", type=float, required=True)
    parser.add_argument("--hour", type=float, default=10)
    parser.add_argument("--june", action="store_true")
    parser.add_argument("--samples", type=int, default=16)
    parser.add_argument("--large", action="store_true")
    parser.add_argument("--gpu", action="store_true")
    parser.add_argument("--exchange", action="store_true")
    parser.add_argument("--interior", help="Interior JSON filename beside the GLB")
    args = parser.parse_args()
    source = args.glb.resolve(strict=True)
    params = StdioServerParameters(
        command=sys.executable,
        args=[str(Path(__file__).with_name("blender_mcp.py"))],
        env={**os.environ, "SKETCH_RENDER_ROOT": str(source.parent)},
    )
    async with stdio_client(params) as streams, ClientSession(*streams) as session:
        await session.initialize()
        result = await session.call_tool(
            "render_house",
            {
                "glb": source.name,
                "output_folder": str(Path(args.output_folder).resolve()),
                "latitude": args.lat,
                "north": args.north,
                "solar_hour": args.hour,
                "december": not args.june,
                "exchange": args.exchange,
                "samples": args.samples,
                "gpu": args.gpu,
                "large": args.large,
                "interior": args.interior,
            },
        )
        for block in result.content:
            print(block.text)
        return int(result.isError)


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
