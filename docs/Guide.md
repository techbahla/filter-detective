# Filter Detective 2.0

Measure an effect from two generated charts. Test the resulting colour table on
new images. Export a look, a reusable program or processed photos.

## First run

1. Switch from Warm grade to Warm + blur. Both report about 0.35 colour error.
   The extra blur increases the peak stripe score from zero to about 63.17.
2. Select Apply. The test chart is already loaded with a reference image.
   Try the horizontal box blur checkbox. The mean error should fall from
   about 20.52 to 0.21 on this synthetic example. Use Reference and Error map
   to inspect the difference. The chart is displayed at a reduced scale.
3. Choose Open photo for your own opaque PNG or JPEG. A reference is optional.
   It should be the same photo, processed by the original filter, with the
   same pixel dimensions, alignment and orientation.
4. Choose Save PNG for a full frame. Batch ZIP accepts up to 20 photos and
   100 MiB of output. Names are numbered to avoid collisions. A failed batch
   stops before export. Try fewer or smaller images.

## Measure a new filter

You need an effect you can apply to new inputs. A single finished photo alone
cannot produce this calibration. Work on copies. The app uses 8-bit RGB values.

1. Select New test and Save A. Keep a separate folder for each experiment.
2. Process A without scaling, cropping, rotation, transparency or overlays.
   Export an opaque colour PNG, 1920 x 1080, 8 bits per channel. Use a lossless
   workflow. First test your export with all effects off. Record those scores.
3. In a fresh run, add the desired effect to A and choose Load filtered A.
   The first 4,913 patches form a 17 x 17 x 17 colour lookup table. The other
   271 patches measure interpolation error on colours withheld from fitting.
4. Select Save B. It uses one of the hardest colours from this particular A.
   Process this newly generated B with precisely the same settings. Select
   Load filtered B and review the analysis. Check file names carefully. The
   app cannot reliably detect a wrong chart that has the correct dimensions.
5. Try Apply on a separate photo. Vary Strength. At 0% you get the original.
   At 100% you get the full prediction. A possible horizontal detail effect
   can be enabled if available. Test it with a new reference before using it.
6. Save project before closing. Use Open file to restore a .fd.json project.
   It contains the table, report and settings. Reopen your own photos and
   reference separately. If you need filtered A or B again, keep those PNGs.
   Never use a report JSON as a project.

For the included sample files, load samples/blur-A.png and samples/blur-B.png
as filtered A and B in a new test. samples/chart.png is the original A.

## DaVinci Resolve example

Start with a clean 1920 x 1080 SDR timeline with square pixels. Use a simple
DaVinci YRGB project and avoid unintended colour conversions. Place A on the
timeline. On the Color page, make one small saturation change. In Edit, use
File > Export > Current Frame as Still and choose PNG. Save A, then repeat
with the corresponding new B, applying the saved grade once. Keep the same
colour pipeline for both. If your export is 16-bit, convert both to opaque
8-bit RGB PNGs with the same editor settings. Check the ungraded control too.

To try the result, use Project Settings > Color Management > Open LUT Folder.
Copy the .cube there under a unique name. Click Update Lists and save. Apply
it to a clean node from the LUT menu without the original effect. For the
closest comparison use trilinear interpolation. Exact menu labels can vary.
Reference: Blackmagic Design, The Colorist Guide to DaVinci Resolve 20,
pages 343–358.
https://documents.blackmagicdesign.com/UserManuals/DaVinci-Resolve-20-Colorist-Guide.pdf

## What the measurements mean

- Colour error averages absolute differences in RGB values over the 271
  withheld patches. Zero means identical values. Rounding alone can produce
  a small positive score. This is not a perceptual colour metric.
- Peak stripe error is the largest of five mean differences between alternating
  stripe colours and their wide reference blocks. The widths range from 32
  pixels down to 2. Scaling, grain and compression can also raise the score.
- A value above 2 triggers an inspection prompt. This is a heuristic. Use your
  control export as a baseline. There is no universal pass score.
- The detail estimator compares horizontal box, Gaussian and sharpening
  candidates against the stripes. The reported improvement on chart B is
  a fit on the same chart. Verify independently. It cannot infer vertical
  behaviour from vertical stripes, or reproduce arbitrary 2D effects.
- The reference score in Apply measures full-image RGB mean absolute error.
  Worst pixel is the highest mean across three channels at one pixel. The
  orange error map reaches full brightness at 32 levels of difference.

## Export formats

- .cube stores colour at your selected strength. It cannot encode blur,
  sharpening, grain, local masks, scene adaptation, HDR transforms or motion.
  For imports, use a single 3D red-fastest RGB table of size 2–65 with input
  domain 0–1 and outputs 0–1. No 1D shaper, ranges or HDR values.
- .fd.json restores the unblended table, settings and calibration report.
- report.json is for inspection. When a reference is present, it includes
  the comparison score. No source images are embedded.
- .py embeds your LUT, strength and selected detail operation. To use the
  exported program, install Python 3.12 or 3.13 and run the following commands
  in a terminal in its folder. On macOS use python3 instead of python if needed.

      python -m pip install numpy Pillow
      python filter.py input.png output.png

- PNG and batch ZIP use the current settings. PNG output is flattened 8-bit
  colour. Metadata and source profiles are not preserved. The comparison
  divider and error map are for display only.

## Practical limits

Use opaque photos up to 16 megapixels, 16,384 px per side and 64 MiB per
input. Large files may need significant memory. Avoid HDR, camera raw, log
and wide-gamut inputs. Use a consistent SDR working space. Browser and
system colour conversion can vary. CPU processing is local. There is no
account or automatic cloud sync. The software cannot recover the editor's
source, exact sliders or node tree. Always check real photos as well.
