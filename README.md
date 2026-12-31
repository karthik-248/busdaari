# Busdaari

Public transport trip planner for India: state and city buses, every train, local trains, metros and ferries, in nine languages.
Plain HTML, CSS and JavaScript. No build step, no API key, no server code. All planning happens in the visitor's browser.

## Run it
    python3 -m http.server 8000
Open http://localhost:8000 (opening index.html directly won't work, because the data is fetched).

## Deployment
The site is https://busdaari.vercel.app. Vercel deploys every push to `main` by itself.
GitHub Actions (.github/workflows/deploy.yml) rebuilds the timetables on the 3rd of each month and pushes them, which makes Vercel deploy again. It keeps the old data if the new feed looks broken. It also keeps karthik-248.github.io/busdaari forwarding to the Vercel address (files in redirect/).
Vercel's free Hobby plan is for personal, non-commercial use.

## Accounts (Firebase, free Spark plan)
Accounts are off until js/config.js has your project's web settings.
1. Create a project at https://console.firebase.google.com and add a Web app. Copy its `firebaseConfig` values into `firebase:` in js/config.js. These values are public by design.
2. Authentication, Sign-in method: turn on Email/Password and Google. Settings, Authorized domains: add `busdaari.vercel.app`.
3. Firestore Database: create it in production mode, region asia-south1 (Mumbai). In Rules, paste firestore.rules and publish.
Problem reports arrive in the `reports` collection. Read them in the Firebase console.

### Phone number login (costs money)
1. Firebase console: upgrade the project to the Blaze plan. SMS to India is billed per message after a small daily free amount, so set a budget alert.
2. Authentication, Sign-in method: turn on Phone. Settings, SMS region policy: allow only India.
3. In js/config.js set `login: { phone: true, ... }`.

### Apple login (needs the paid Apple Developer Program)
1. In the Apple developer site create an App ID and a Services ID with Sign in with Apple, return URL `https://busdaari.firebaseapp.com/__/auth/handler`, and a key.
2. Firebase, Authentication, Sign-in method: turn on Apple and enter the Services ID, team ID and key.
3. In js/config.js set `login: { apple: true, ... }`.

## Android app
android/ is a small app that opens the site full screen, so site updates reach it without a new release.
.github/workflows/android.yml builds it free on GitHub: Actions, Android app, Run workflow, then download `busdaari-android`.
- Without a key it makes a test .apk, which shows an address bar.
- With the repository secrets `ANDROID_KEY` and `ANDROID_KEY_PASSWORD` it makes the .aab for Play Store and a signed .apk. The key is not in this repository. Never commit it, and keep a backup.
- After the first Play upload, copy the App signing SHA-256 fingerprint from Play Console into .well-known/assetlinks.json next to the one there, or the Play version will show an address bar.
Play Store: developer account, privacy link https://busdaari.vercel.app/#privacy, account deletion link https://busdaari.vercel.app/#account, a closed test for new personal accounts, then production.

## iPhone app
Not built yet: it needs the Apple Developer Program and Xcode. Apple rejects apps that are only a website in a frame, so it will need native parts such as Google and Apple login, share and notifications. Until then, Safari's Share, Add to Home Screen gives an app icon.

## Files
- data/p/: one file per state, and rail.json with every train. data/find/: stop search, split by first two letters. data/towns.json, data/meta.json. All generated: do not edit by hand.
- tools/build_data.py builds them. tools/packs.json says which feeds make up each state. tools/rides.json lists towns with Rapido, Ola and Uber. tools/build_towns.py makes the town list.
- js/planner.js: the search (RAPTOR) and ranking. The ranking formula is `r.score`; fares are in `RATE` and `RIDE`.
- js/engine.js, js/worker.js: load the states a trip needs and run searches in the background.
- js/app.js: the interface. js/i18n.js and js/lang/: languages. js/account.js: sign-in, saved trips, reports.
- sw.js: offline support. Timetables are saved on the device by js/engine.js.

## Refresh the timetables by hand
Download the feeds named in tools/packs.json (paths are in feeds.json at https://github.com/reclaimchennai/India_GTFS) as gtfs/<id>.zip, then:

    pip install geonamescache
    python3 tools/build_towns.py gtfs/towns.json
    python3 tools/build_data.py gtfs data gtfs/towns.json

## Licences: check before going commercial
- Most bus feeds and the railway feed state no licence, and about 40 city feeds come from Chalo. Ask the publishers before commercial use, ads included. Sources: https://github.com/reclaimchennai/India_GTFS#sources-and-licences
- TGSRTC data needs the credit "Contains data provided by TGSRTC". Metro stations are © OpenStreetMap contributors, ODbL. Both credits are in the footer; keep them.

## Known limits
- Timetable times, not live. Times at in-between bus stops are often worked out from the start time.
- City times from Chalo were sampled on one Monday and are used for every day.
- State buses are missing for Jharkhand, Chhattisgarh, Odisha, Meghalaya, Nagaland, Tripura and some of Madhya Pradesh and Rajasthan. Trains cover all of India.
- Bus times in Uttar Pradesh, Himachal Pradesh and Maharashtra are the least certain: many stops had to be dropped, or times were read from scanned boards.
- Bus, train and ride fares are estimates. Metro uses token fares.
- Straight-line distances are used for walks and booked rides.
- Ola's official deep links need a partner token in `utm_source`. Rapido publishes no link that fills in the trip.
- Place search (Nominatim) and map tiles use OpenStreetMap's free services, meant for light use.
