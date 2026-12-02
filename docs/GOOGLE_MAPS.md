# Autoplan site location

The current pilot direction is solar planning. The Site & access stage includes Google Maps satellite/road views, Philippine place search, map pin placement and manual coordinates. Location is a project reference only: no roof boundary, dimension, irradiance, structural suitability or energy result is derived from the map.

## Configuration

Enable Maps JavaScript API and Places API (New) in a billing-enabled Google Cloud project. Set `GOOGLE_MAPS_BROWSER_API_KEY` in the root `.env`; the existing `GOOGLE_MAPS_API_KEY` name also works as a fallback. Restrict this browser key to the actual development/production websites and those two APIs. Use a separate credential for server services.

The browser intentionally receives the restricted browser key from `GET /api/planning/maps-config` (`Cache-Control: no-store`). Other environment values are not returned. No Vite key substitution or key committed in built JavaScript is needed. Cloud Run must receive the same browser-key environment setting when deployment is requested; the local `.env` is not deployed. Both deployment paths update named environment variables while preserving separately provisioned values such as the Maps key.

`./scripts/dev.sh` builds and serves the app on `http://127.0.0.1:8011`. For frontend iteration, also run `npm run dev --prefix frontend` and open `http://127.0.0.1:5173`. Add the origins actually used to the key's website restrictions. Restart the backend after changing `.env`.

## Interaction and storage

Open Start planning, confirm a programme, then open Site & access. Search for a place or click to place a pin. Save a location candidate and review it before confirming the stage. In an open strategy editor, the location updates that edit first. Candidate acceptance, stale-version checks, undo/redo and downstream invalidation use the existing planning workflow.

Google place selections persist only `{source: "google_places", place_id: "..."}`. Address and coordinates are resolved live when viewed; Google-derived content is not written to immutable artifacts, drafts or exports. User-entered/map-clicked project coordinates persist with `source: "user"` and an explicit basis. Missing locations remain absent. AI cannot create or relocate a project location; generated access alternatives preserve the accepted location through deterministic code.

Location types live in `backend/site_location.py`, outside the frozen geometry/checker model contract. Geographic coordinates never become local site polygons or inputs to the engineering engine.

The map has an explicit responsive height, initializes after its container mounts, responds to container resizes and shows loading status until imagery arrives. Script/configuration failures offer retry; authentication/imagery failures offer reload and coordinate entry. Coordinate entry works without Maps credentials or connectivity to Google (the application server is still required to save).

## Pilot checks

Use Google Cloud budgets/alerts and API quotas to control pilot usage. Budgets notify; they do not cap spending. Keep Google's built-in attribution visible and provide the pilot's public Terms and Privacy pages before public launch.

References: [Google key restrictions](https://developers.google.com/maps/api-security-best-practices), [Autocomplete widget](https://developers.google.com/maps/documentation/javascript/place-autocomplete-new), [Places data and attribution policy](https://developers.google.com/maps/documentation/places/web-service/policies).
