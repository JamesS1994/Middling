# Middling

Find a fair place to meet. Enter two or more UK towns, cities or postcodes and Middling suggests a fair town to meet in and shows how long each drive is. It can also use straight lines instead of driving times.

With three or more homes there are two kinds of middle:

- **Least driving overall** (or **Overall middle** for straight lines): leans towards where most people live.
- **Nobody goes too far**: keeps the longest journey as short as possible.

Driving times are typical times without traffic. If the driving service is unavailable, Middling falls back to the straight-line middle and says so.

## Putting it online

It is a plain static site with no build step. In the repository, open **Settings → Pages**, choose **Deploy from a branch**, then pick `main` and `/ (root)`.

To run it locally, use `python3 -m http.server` and open http://localhost:8000. Opening `index.html` directly will not work.

## Privacy

Entries are saved only in the browser they were typed in. Postcodes and small or unrecognised place names are sent to postcodes.io to find where they are. In driving mode, the homes' map positions (to about 100 metres) are sent to the public OSRM server. The names of people are never sent. Map images come from OpenStreetMap.

## Credits

- Map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, shown with [Leaflet](https://leafletjs.com)
- Postcodes and small places: [postcodes.io](https://postcodes.io)
- Driving times: [OSRM](https://project-osrm.org), using OpenStreetMap roads
- Town list (`places.json`): [GeoNames](https://www.geonames.org), CC BY
- Font: Overpass, SIL Open Font License
