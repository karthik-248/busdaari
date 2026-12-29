# Busdaari

Public transport trip planner for Andhra Pradesh and Telangana: APSRTC and TGSRTC buses, city buses, trains, MMTS and Hyderabad Metro.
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

## Files
- data/: stops, services and fares, generated. Do not edit by hand.
- tools/build_data.py: rebuilds data/ from the open feeds.
- js/planner.js: the search (RAPTOR) and ranking. The ranking formula is `r.score`; fares are in `RATE` and `RIDE`.
- js/engine.js, js/worker.js: load the data and run searches in the background.
- js/app.js: the interface. js/i18n.js: Telugu. js/account.js: sign-in, saved trips, reports.
- sw.js: offline support. Timetables are saved on the device by js/engine.js.

## Refresh the timetables by hand
1. From https://github.com/reclaimchennai/India_GTFS download andhra-pradesh/apsrtc.zip, andhra-pradesh/vijayawada/bus.zip, telangana/tgsrtc.zip, telangana/hyderabad/metro.zip and india/indian-railways.zip.
2. Unzip them into gtfs/ap, gtfs/vja, gtfs/ts, gtfs/metro and gtfs/rail.
3. Run `python3 tools/build_data.py gtfs data`. Trains outside their running dates are dropped, so rebuild every month or so.

## Licences: check before going commercial
- The APSRTC, TGSRTC statewide, Vijayawada (from Chalo) and railway feeds state no licence. Ask the publishers before commercial use.
- TGSRTC data needs the credit "Contains data provided by TGSRTC". Metro stations are © OpenStreetMap contributors, ODbL. Both credits are in the footer; keep them.

## Known limits
- Timetable times, not live. Times at in-between bus stops are often worked out from the start time.
- Vijayawada city times were sampled on one Monday and are used for every day.
- Bus, train and ride fares are estimates. Metro uses token fares.
- Straight-line distances are used for walks and booked rides.
- Ola's official deep links need a partner token in `utm_source`. Rapido publishes no link that fills in the trip.
- Place search (Nominatim) and map tiles use OpenStreetMap's free services, meant for light use.
