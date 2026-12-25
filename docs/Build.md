# Build and verification guide

Run all commands from the repository root. Use Python 3.12 or 3.13. On systems where Python is named python3 or py, use that executable for the first command.

## 1. Isolate the build tools

Windows Command Prompt

```bat
py -m venv .venv
.venv\Scripts\activate.bat
```

macOS or Linux

```sh
python3 -m venv .venv
source .venv/bin/activate
```

## 2. Build the portable interface

```sh
python tools/bundle.py
```

This needs only the Python standard library. Open dist/FilterDetective.html. The native hosts embed exactly this UI. The standalone copy docs/index.html is provided for convenience. When editing the interface, regenerate it with the command in the README.

## 3. Windows x64

The Windows build uses Zig as a C compiler. It can be built on Linux or a Windows development machine.

```sh
python -m pip install ziglang==0.14.1
python tools/build.py windows
```

The first run downloads Microsoft.Web.WebView2 1.0.2903.40 from NuGet and verifies the package hash. The corresponding loader DLL, license and notices accompany the executable. If needed, place the exact official package at build/webview2.nupkg for an offline rebuild. Keep WebView2Loader.dll beside the EXE. The first resource compiler run can take several minutes. For a custom compiler set ZIG to its executable path.

## 4. Universal macOS

On macOS, install Xcode Command Line Tools. The native build calls xcrun clang for Intel and Apple silicon, applies a local ad hoc signature and checks the result with codesign and lipo. For distribution use a real signing identity and notarization.

```sh
python tools/build.py mac
```

On a Linux build machine with ziglang 0.14.1, the same command cross-compiles both CPU slices. The linker declarations are in native/mac_abi.h and tools/macos.py. The libraries themselves are supplied by macOS. The cross-built executable may have an ad hoc ARM linker signature. There is no Developer ID signature or notarization. Prefer a fresh Mac-native build for public releases.

To build both from Linux, install ziglang as above and run python tools/build.py all. Results appear under dist/. The build tools recreate only their own staging folders inside build/. The distribution ZIPs include the portable HTML and guide.

## 5. Automated checks

```sh
python -m pip install -r cli/requirements.txt playwright
python -m unittest discover -s cli -v
python -m playwright install chromium webkit
python tests/smoke.py
```

To repeat with WebKit run WEBKIT=1 python tests/smoke.py on macOS or Linux. In Command Prompt use set WEBKIT=1 on a separate line. Linux may need the browser system dependencies from Playwright. For a custom browser use CHROMIUM or WEBKIT_BIN.

The tests exercise real chart downloads, synthetic filter measurements, image comparison, PNG and batch output, project reopening, .cube import and generated Python. Native bridges are simulated in these tests. To inspect both built archives run python tests/packages.py all. A single target, windows or mac, is also supported.

The optional reference CLI runs independently with NumPy and Pillow. For example, run python cli/detective.py demo demo-output in a new folder path. The CLI demonstrates the 17-point fitting process. New desktop features such as batch export and fitted kernels live in src/.

Optional icon rebuild: install resvg-py==0.6.0 and run python tools/icons.py. Prebuilt icons are tracked in assets/.

## 6. Manual native check before release

- Extract the full ZIP. Verify the icon, window, resizing and closing on the target computer.
- Open each included sample through the system file picker. Confirm 0.35 colour error and 63.17 peak stripe error for the blur case.
- Save a project into a fresh folder, reopen it and compare a local photo to an aligned reference. Test cancelling a dialog and using a path with non-ASCII characters.
- Export a .cube, JSON report, PNG, Python file and batch ZIP. Verify the outputs and check a real editor with a control export.
- Confirm no project media is needed to run either demo. If the unsigned native app is blocked, use the browser copy or a locally reviewed build.
