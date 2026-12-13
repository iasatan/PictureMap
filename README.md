# PictureMap

Static, build-free PWA: add photos, see them on an OpenStreetMap map (via EXIF GPS), export the map as a PNG with copyable coordinates.

- Photos without GPS can be placed manually ("Place" in the list).
- Everything runs locally; photos never leave the device.
- iOS: Share → Add to Home Screen.

## Deploy (GitHub Pages, no Actions)
Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.

## Run locally
`python3 -m http.server` and open http://localhost:8000