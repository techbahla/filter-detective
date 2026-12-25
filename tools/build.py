"""From the repository root, run python tools/build.py [windows|mac|all]."""

import argparse, hashlib, os, plistlib, shutil, subprocess, sys, urllib.request, zipfile
from pathlib import Path
from bundle import bundle
from macos import universal

CACHE = Path("build")
OUT = Path("dist")
VERSION = "2.0.0"
SDK = "1.0.2903.40"
NUGET = f"https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{SDK}/microsoft.web.webview2.{SDK}.nupkg"
DIGEST = "ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74"


def compiler():
    if os.getenv("ZIG"):
        return os.environ["ZIG"]
    try:
        import ziglang

        return str(
            Path(ziglang.__file__).parent / ("zig.exe" if os.name == "nt" else "zig")
        )
    except ImportError:
        if shutil.which("zig"):
            return "zig"
        raise SystemExit(
            "Install the build compiler with python -m pip install ziglang==0.14.1"
        )


def stage(platform):
    stage = CACHE / ("package-" + platform)
    if stage.exists():
        shutil.rmtree(stage)
    stage.mkdir(parents=True)
    shutil.copy2(OUT / "FilterDetective.html", stage)
    shutil.copytree("samples", stage / "samples")
    shutil.copy2("docs/Guide.md", stage / "User-guide.txt")
    shutil.copy2("docs/" + platform + ".txt", stage / "Start-here.txt")
    return stage


def pack(stage, platform):
    path = OUT / f"Filter-Detective-{VERSION}-{platform}.zip"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for p in sorted(stage.rglob("*")):
            if not p.is_file():
                continue
            rel = p.relative_to(stage).as_posix()
            entry = zipfile.ZipInfo("Filter Detective/" + rel)
            entry.create_system = 3
            entry.external_attr = (
                0o100755 if "/MacOS/" in rel or rel.endswith(".exe") else 0o100644
            ) << 16
            z.writestr(
                entry,
                p.read_bytes(),
                compress_type=zipfile.ZIP_DEFLATED,
                compresslevel=9,
            )
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
    print(path)


def windows():
    dest = stage("windows")
    pkg = CACHE / "webview2.nupkg"
    if not pkg.exists():
        with urllib.request.urlopen(NUGET, timeout=90) as res:
            data = res.read()
        if hashlib.sha256(data).hexdigest() != DIGEST:
            raise ValueError("Unexpected WebView2 SDK package.")
        pkg.write_bytes(data)
    if hashlib.sha256(pkg.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Check the cached WebView2 package.")
    with zipfile.ZipFile(pkg) as z:
        (CACHE / "WebView2.h").write_bytes(z.read("build/native/include/WebView2.h"))
        for file, name in [
            ("runtimes/win-x64/native/WebView2Loader.dll", "WebView2Loader.dll"),
            ("LICENSE.txt", "WebView2-LICENSE.txt"),
            ("NOTICE.txt", "WebView2-NOTICE.txt"),
        ]:
            (dest / name).write_bytes(z.read(file))
    subprocess.run(
        [
            compiler(),
            "cc",
            "-target",
            "x86_64-windows-gnu",
            "-I",
            "native",
            "-I",
            "build",
            "-I",
            ".",
            "native/windows.c",
            "native/app.rc",
            "-o",
            dest / "FilterDetective.exe",
            "-Os",
            "-s",
            "-Wl,--subsystem,windows",
            "-luser32",
            "-lole32",
            "-lshell32",
            "-lcomdlg32",
            "-lcrypt32",
        ],
        check=True,
    )
    pack(dest, "Windows-x64")


def mac():
    dest = stage("mac")
    app = dest / "Filter Detective.app"
    contents = app / "Contents"
    binary = contents / "MacOS" / "FilterDetective"
    binary.parent.mkdir(parents=True)
    res = contents / "Resources"
    res.mkdir()
    shutil.copy2("assets/App.icns", res)
    info = {
        "CFBundleName": "Filter Detective",
        "CFBundleDisplayName": "Filter Detective",
        "CFBundleExecutable": binary.name,
        "CFBundleIdentifier": "local.filterdetective.desktop",
        "CFBundleShortVersionString": VERSION,
        "CFBundleVersion": "200",
        "CFBundleIconFile": "App.icns",
        "CFBundleInfoDictionaryVersion": "6.0",
        "CFBundlePackageType": "APPL",
        "LSMinimumSystemVersion": "12.0",
        "NSHighResolutionCapable": True,
        "LSApplicationCategoryType": "public.app-category.photography",
    }
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    universal(CACHE.resolve(), binary, compiler() if sys.platform != "darwin" else None)
    if sys.platform == "darwin":
        subprocess.run(["codesign", "--force", "--sign", "-", app], check=True)
        subprocess.run(["codesign", "--verify", "--strict", app], check=True)
        subprocess.run(["lipo", "-verify_arch", "arm64", "x86_64", binary], check=True)
    pack(dest, "macOS-Universal")


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument(
        "platform", nargs="?", choices=["mac", "windows", "all"], default="all"
    )
    opt = args.parse_args()
    bundle()
    if opt.platform in ("windows", "all"):
        windows()
    if opt.platform in ("mac", "all"):
        mac()
