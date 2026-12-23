# OneTV

OneTV is a Capacitor app for browsing and playing live TV streams from the public IPTV-org M3U playlist.

## Requirements

- Node.js 22 or later
- Android Studio and an Android SDK to build the Android app

## Android

Install dependencies, then sync the web app into the Android project:

```sh
npm install
npm test
npm run android:sync
npm run android:open
```

`npm run android:add` is only needed if the Android platform has not been added yet.

## Web assets

`npm run prepare:web` copies the app into `www/` and generates the HLS.js, Capacitor, and native video-player bundles. The root `index.html` uses the checked-in `vendor/` bundles and can be served directly, including by GitHub Pages. Configure Pages to deploy the `main` branch from `/(root)`. On Android, run `npm run android:sync` and rebuild the app after changing these assets. HLS.js playback waits for up to three seconds of buffered video, with a seven-second maximum startup wait. To try the web version from the project folder:

```sh
npm run prepare:web
python -m http.server 8000 --directory www
```

Open `http://127.0.0.1:8000/`.

## Notes

- The catalog is loaded from `https://iptv-org.github.io/iptv/index.m3u`; the app does not host or rebroadcast video.
- Stream availability and playback compatibility depend on each channel's source and device.
- Android uses a native video player for streams. Android's cleartext HTTP permission is enabled app-wide because the playlist contains many HTTP sources, including 24 Horas Chile; that traffic is not encrypted and could be intercepted or altered.
- A web page served over HTTPS cannot play HTTP video streams in the browser; those channels require HTTPS sources or an authorized HTTPS hosting solution.
- The current playlist does not provide country metadata, so the country filter is hidden unless a playlist supplies it.
- The playlist does not include an electronic program guide (EPG).
- Building and publishing for iOS requires macOS and Xcode. Huawei AppGallery uses an Android build and its own submission process.
