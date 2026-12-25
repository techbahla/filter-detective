"""Build a universal Mach-O. Link to Apple frameworks supplied on the user's Mac."""

from pathlib import Path
import struct, subprocess, sys


def stubs(folder):
    # Link-time declarations only. No SDK or Apple implementation is packaged.
    frameworks = {
        "Foundation": ["NSString", "NSData"],
        "AppKit": [
            "NSApplication",
            "NSOpenPanel",
            "NSSavePanel",
            "NSMenu",
            "NSMenuItem",
            "NSWindow",
        ],
        "WebKit": ["WKWebViewConfiguration", "WKWebView"],
    }
    symbols = {k: ["_OBJC_CLASS_$_" + s for s in v] for k, v in frameworks.items()}
    symbols["CoreFoundation"] = ["___CFConstantStringClassReference"]
    symbols["objc"] = [
        "_OBJC_CLASS_$_NSObject",
        "_OBJC_METACLASS_$_NSObject",
        "_objc_msgSend",
        "_objc_autoreleasePoolPop",
        "_objc_autoreleasePoolPush",
        "__objc_empty_cache",
        "_objc_opt_class",
        "_objc_opt_new",
        "_objc_opt_isKindOfClass",
        "_objc_alloc_init",
        "_objc_alloc",
        "_objc_allocWithZone",
        "_objc_msgSendSuper2",
        "_objc_opt_self",
        "_objc_release",
        "_objc_retain",
    ]
    for name, syms in symbols.items():
        install = (
            "/usr/lib/libobjc.A.dylib"
            if name == "objc"
            else f"/System/Library/Frameworks/{name}.framework/Versions/C/{name}"
        )
        if name in ("WebKit", "CoreFoundation"):
            install = install.replace("Versions/C", "Versions/A")
        (folder / f"lib{name}.tbd").write_text(f"""--- !tapi-tbd
tbd-version: 4
targets: [ x86_64-macos, arm64-macos ]
install-name: '{install}'
exports:
  - targets: [ x86_64-macos, arm64-macos ]
    symbols: [ {", ".join(syms)} ]
...
""")


def universal(folder, out, zig):
    if sys.platform == "darwin":
        subprocess.run(
            [
                "xcrun",
                "clang",
                "-arch",
                "x86_64",
                "-arch",
                "arm64",
                "-mmacosx-version-min=12.0",
                "-I",
                folder,
                "-fno-objc-arc",
                "-fblocks",
                "-Os",
                "native/mac.m",
                "-framework",
                "Cocoa",
                "-framework",
                "WebKit",
                "-o",
                out,
            ],
            check=True,
        )
        return
    stubs(folder)
    data = bytearray(48)
    struct.pack_into(">II", data, 0, 0xCAFEBABE, 2)
    for i, arch in enumerate(["x86_64", "aarch64"]):
        thin = folder / ("mac-" + arch)
        subprocess.run(
            [
                zig,
                "cc",
                "-target",
                arch + "-macos.12.0",
                "-Os",
                "-DFD_CROSS",
                "-I",
                folder,
                "-fblocks",
                "-fno-objc-arc",
                "native/mac.m",
                "-L",
                folder,
                "-lAppKit",
                "-lFoundation",
                "-lCoreFoundation",
                "-lWebKit",
                "-lobjc",
                "-o",
                thin,
            ],
            check=True,
        )
        piece = thin.read_bytes()
        assert piece[:4] == b"\xcf\xfa\xed\xfe"
        cpu, sub = struct.unpack_from("<II", piece, 4)
        data += bytes((-len(data)) % 16384)
        struct.pack_into(
            ">IIIII", data, 8 + 20 * i, cpu, sub, len(data), len(piece), 14
        )
        data += piece
    out.write_bytes(data)
    out.chmod(0o755)
