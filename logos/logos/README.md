# ContestBell logos

Copy this whole `logos` folder into your project as `public/logos/`.

```
public/logos/
  brand/
    contestbell-mark.svg        mark for DARK backgrounds (header/footer in dark theme)
    contestbell-mark-light.svg  mark for LIGHT backgrounds
    contestbell-icon.svg        app icon (amber rounded square)
    favicon.svg                 favicon
    icon-192.png, icon-512.png, apple-touch-icon.png   (only if generated, for the PWA manifest)
  platforms/
    codeforces.svg  codechef.svg  leetcode.svg  atcoder.svg
    hackerrank.svg  hackerearth.svg  topcoder.svg  geeksforgeeks.svg
    (you add these, see platforms/README.txt)
```

The marks are cropped tight (no empty padding), so they size predictably.
The "ContestBell" wordmark is NOT in the SVG on purpose: render it as live text
next to the mark (font: Sora 700, "Contest" in the text colour, "Bell" in amber)
so it stays sharp and follows the theme.
