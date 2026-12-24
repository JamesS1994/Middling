# Middling

Find a fair place to meet. Enter two or more UK towns, cities or postcodes and Middling shows roughly where the middle is, the towns closest to it, and how far each home is.

With three or more homes there are two kinds of middle:

- **Overall middle**: the average of all the homes, so it leans towards where most people live.
- **Nobody goes too far**: the point that keeps the longest journey as short as possible.

Distances are straight lines, so driving will be further.

## Putting it online

It is a plain static site with no build step. In the repository, open **Settings → Pages**, choose **Deploy from a branch**, then pick `main` and `/ (root)`.

To run it locally, use `python3 -m http.server` and open http://localhost:8000. Opening `index.html` directly will not work.

## Privacy

Entries are saved only in the browser they were typed in. Postcodes and small or unrecognised place names are sent to postcodes.io to find where they are. Map images come from OpenStreetMap.

## Credits

- Map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, shown with [Leaflet](https://leafletjs.com)
- Postcodes and small places: [postcodes.io](https://postcodes.io)
- Town list (`places.json`): [GeoNames](https://www.geonames.org), CC BY
- Font: Overpass, SIL Open Font License
