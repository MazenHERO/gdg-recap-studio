# GDG Recap Studio

Upload a session album, generate a four- or five-photo collage, adjust the chosen photos, and download a 1080 × 1350 PNG. The app also produces editable social and WhatsApp copy.

## Downloads

- [Windows EXE](https://github.com/MazenHERO/gdg-recap-studio/releases/latest/download/GDG_Recap_Studio.exe)
- [Android APK](https://github.com/MazenHERO/gdg-recap-studio/releases/latest/download/GDG_Recap_Studio_Android.apk)

On Android 7.0 or newer, open the downloaded APK and allow your browser or file manager to install it if prompted. Open GDG Recap Studio from the app drawer, pick the session photos, and use Download PNG to choose where to save your collage. The installed app keeps its history on the device and works without a connection.

To build the Android APK, use JDK 17 and Android SDK Platform 35 with Build Tools 35.0.0, then run `bash android/build.sh`. Without configured signing secrets, CI creates a temporary signing key. An APK signed with a different key requires uninstalling the previous build before installing it, which clears its local history. For a stable signing key, set the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`, and `ANDROID_KEY_ALIAS` before distributing a build.

## iPhone and iPad

The iOS edition is an installable web app. Open the HTTPS deployment in Safari, choose **Share → Add to Home Screen**, enable **Open as Web App** if shown, and tap **Add**. Use **Share PNG** to send a collage or save it to Photos or Files. Recap history is stored on the device. After the first successful online visit, the app shell is also available offline.

To host the standalone web edition, serve the `public/` directory over HTTPS. The web app uses local processing and history by default. A deployment with the existing worker can enable the optional shared history and GPT features.

## Windows executable

Open GDG_Recap_Studio.exe and keep its small launcher window open while editing in your browser. The executable serves the bundled app on your computer and needs no Python or Node installation. It uses the Windows .NET Framework. Recap history in this version belongs to this browser on this device.

To build it from source, run powershell -File desktop/build.ps1 on Windows. GitHub Actions builds a Windows executable artifact for each checked commit. To update a local copy, download and replace the executable. The hosted web app uses the shared URL and deploys automatically after configuration.

## Run locally

From this directory, run `python -m http.server 8000 --bind 127.0.0.1 --directory public` and open http://localhost:8000. To run the checks, use `node --check public/studio.mjs` and `node --test`.

Local mode ranks photos using edge detail and exposure, favors visually distinct shots, and fills smaller albums with the available photos. Saved recaps and captions stay in IndexedDB in that browser. Uploads support up to 60 browser-decodable photos, 30 MB each.

## Set up the shared GDG app

1. Create your GitHub repository, push this directory to its `main` branch, and enable GitHub Actions.
2. In the GDG Cloudflare account, enable R2 and create a **private** bucket named `gdg-recap-studio` or set a different bucket name in `wrangler.toml`.
3. Run `npx wrangler deploy` once from this directory using the intended Cloudflare account. Set `TEAM_CODE` with `npx wrangler secret put TEAM_CODE`. Use a long random shared code. Team members connect from **Recap history**. The displayed author name is self-reported.
4. In GitHub Actions settings, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repository secrets and set the repository variable `CLOUDFLARE_DEPLOY` to `true`. Pushes to `main` deploy after the checks pass. The team keeps using the same Worker URL.
5. To enable optional GPT-assisted selection, run `npx wrangler secret put OPENAI_API_KEY` with a key from the intended OpenAI API project. Connected organizers can enable GPT when generating. The backend sends up to 24 thumbnails and the session details to OpenAI, then the browser uses the original photos to build the collage. Built-in selection and captions remain available if GPT is disabled or fails.

Use **Save to history** to share a finished recap with the team. Shared history shows the 50 newest saved outputs. An entry contains the rendered image, captions, and selected filenames. Photo swaps and cropping are available in the current editing session. Original albums stay in the browser while editing. The studio and exported collage use the supplied GDG mark and Google blue, red, yellow, and green accents.

This app's GPT integration runs through the OpenAI API. A ChatGPT command interface would be a separate integration.

