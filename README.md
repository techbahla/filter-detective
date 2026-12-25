# Filter Detective

An offline desktop tool for measuring a photo filter and checking what a colour lookup table misses. Includes a Windows x64 host, a universal macOS host and a self-contained browser edition. Version 2.0.0.

**Try it** by opening [docs/index.html](docs/index.html) from an extracted copy of this repository in a desktop browser. No account, server, Python installation or AI service is needed to use the app.

**Start a test** with the two supplied demos. Select **Warm + blur**, then **Apply**. Toggle the suggested detail operation and compare the output with the filtered stripe chart. Use a separate photo and matching reference for an independent check.

- [User guide and DaVinci Resolve workflow](docs/Guide.md)
- [Build and test](docs/Build.md)
- [Upload to GitHub and prepare a release](docs/GitHub.md)
- [Release notes](CHANGELOG.md)

## What it does

1. Generates a full HD chart with 4,913 training colours and 271 held-out colours.
2. Fits a 17³ RGB lookup table and scores interpolation on the held-out patches.
3. Generates a second pattern using a difficult input colour. Compares fine stripes with flat controls and fits a small family of horizontal detail filters.
4. Previews the colour transformation and optional detail effect. Supports adjustable strength, reference scoring, an error map and local batch export.
5. Exports PNGs, batch ZIPs, 3D .cube tables, project JSON, analysis reports and standalone editable Python filters.

The filter must be available to process both charts. This estimates behaviour within a fixed SDR colour pipeline. It cannot recover proprietary source code or reproduce arbitrary local, adaptive, vertical, temporal or mask-based effects. The detail estimate is a candidate to test. A .cube carries the colour operation only.

## Run from source

Use Python 3.12 or 3.13 to rebuild the single HTML file from the editable source.

```sh
python tools/bundle.py
```

Open `dist/FilterDetective.html` in a current desktop browser. Work on files in `src/`. To update the included browser copy, run `python -c "import shutil; shutil.copyfile('dist/FilterDetective.html','docs/index.html')"`.

## Repository map

| Path | Role |
| --- | --- |
| src/ | Editable interface, calibration, LUT processing and export code |
| native/ | Win32 WebView2 and AppKit WKWebView hosts |
| tools/ | HTML bundler, desktop packaging and icon generation |
| tests/ | Browser smoke tests and package checks |
| cli/ | Optional Python reference implementation of the calibration workflow |
| assets/ | Original SVG mark, ICO and ICNS application icons |
| samples/ | Generated test inputs and filtered example charts |
| docs/ | User guide, build notes, publishing instructions and portable HTML |
| .github/workflows/ | Test and package automation |

## Distribution

The Windows app requires the Microsoft Edge WebView2 Runtime. The Windows package contains Microsoft's matching x64 loader with its license and notices. The macOS app uses system WebKit. Builds created here have no publisher certificate or Apple notarization. An HTML edition is in both ZIP files.

No project-wide open-source license has been selected. Choose appropriate terms before inviting reuse. See [third-party notes](THIRD_PARTY.md).
