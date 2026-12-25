"""Check ZIP layout, architecture, embedded offline app and permissions."""

from pathlib import Path
from zipfile import ZipFile
import struct, sys, plistlib

root = "Filter Detective/"
ui = Path("dist/FilterDetective.html").read_bytes()
target = sys.argv[1] if len(sys.argv) > 1 else "all"
assert target in ("all", "mac", "windows")


def inspect(pattern):
    path = next(Path("dist").glob(pattern))
    print("Checking", path)
    with ZipFile(path) as z:
        assert z.testzip() is None
        assert z.read(root + "FilterDetective.html") == ui
        assert z.read(root + "Start-here.txt")
        assert z.read(root + "User-guide.txt")
        for f in Path("samples").glob("*.png"):
            assert z.read(root + f.as_posix()) == f.read_bytes()
        if "Windows" in path.name:
            for name in ("FilterDetective.exe", "WebView2Loader.dll"):
                data = z.read(root + name)
                pe = struct.unpack_from("<I", data, 60)[0]
                assert data[:2] == b"MZ" and data[pe : pe + 6] == b"PE\x00\x00\x64\x86"
                if name.endswith(".exe"):
                    assert (
                        ui in data
                        and struct.unpack_from("<H", data, pe + 24 + 68)[0] == 2
                    )
            for file in ("WebView2-LICENSE.txt", "WebView2-NOTICE.txt"):
                assert z.read(root + file)
        else:
            contents = root + "Filter Detective.app/Contents/"
            props = plistlib.loads(z.read(contents + "Info.plist"))
            assert (
                z.read(contents + "Resources/" + props["CFBundleIconFile"])[:4]
                == b"icns"
            )
            file = contents + "MacOS/" + props["CFBundleExecutable"]
            assert (z.getinfo(file).external_attr >> 16) & 0o111 == 0o111
            data = z.read(file)
            assert struct.unpack_from(">II", data) == (0xCAFEBABE, 2)
            for i, cpu in enumerate([0x01000007, 0x0100000C]):
                arch, sub, start, length, align = struct.unpack_from(
                    ">IIIII", data, 8 + 20 * i
                )
                part = data[start : start + length]
                assert cpu == arch and len(part) == length and start % (1 << align) == 0
                assert struct.unpack_from("<II", part) == (0xFEEDFACF, cpu)
                assert ui in part and b"WebKit.framework" in part


if target in ("all", "windows"):
    inspect("*Windows-x64.zip")
if target in ("all", "mac"):
    inspect("*macOS-Universal.zip")
print("Package checks passed.")
