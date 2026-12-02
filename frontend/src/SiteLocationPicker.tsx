import {useEffect, useRef, useState} from 'react';
import {loadGoogleMaps, type SiteLocation} from './googleMaps';
import './siteLocation.css';

const overview = {lat: 12.8797, lng: 121.7740};
const pinBasis = 'User-selected project location; not a survey or roof measurement';

export function SiteLocationPicker({value, disabled, onSave, editing = false}: {
  value: SiteLocation | null;
  disabled: boolean;
  onSave: (location: SiteLocation | null) => void;
  editing?: boolean;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const marker = useRef<google.maps.Circle | null>(null);
  const tileTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const resolvedPlace = useRef<{id: string; point: google.maps.LatLngLiteral; description: string} | null>(null);
  const request = useRef(0);
  const locked = useRef(disabled);
  locked.current = disabled;
  const [ready, setReady] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState<SiteLocation | null>(null);
  const [description, setDescription] = useState('No project location selected.');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [reading, setReading] = useState(false);
  const [mapProblem, setMapProblem] = useState('');
  const [tilesReady, setTilesReady] = useState(false);
  const valueKey = JSON.stringify(value);

  const showPoint = (point: google.maps.LatLngLiteral, userCoordinates = true) => {
    setLatitude(userCoordinates ? String(point.lat) : '');
    setLongitude(userCoordinates ? String(point.lng) : '');
    if (!map.current || !marker.current) return;
    setTilesReady(false);
    clearTimeout(tileTimer.current);
    tileTimer.current = setTimeout(() => setMapProblem('Map imagery has not loaded. Check your connection and reload, or enter project coordinates below.'), 20000);
    marker.current.setCenter(point);
    marker.current.setMap(map.current);
    map.current.setCenter(point);
    map.current.setZoom(18);
  };

  useEffect(() => {
    let active = true;
    let autocomplete: google.maps.places.PlaceAutocompleteElement | undefined;
    const listeners: google.maps.MapsEventListener[] = [];
    let resize: ResizeObserver | undefined;
    let authRejected = false;
    const authFailed = () => {
      authRejected = true;
      if (active) setMapProblem('Google Maps rejected the browser key. Check billing, enabled APIs and allowed website addresses, then reload.');
    };
    window.addEventListener('autoplan-maps-auth-error', authFailed);
    setReady(false);
    setError('');
    setLoadError('');
    setMapProblem('');
    setTilesReady(false);
    void loadGoogleMaps().then(async maps => {
      const {PlaceAutocompleteElement} = await maps.importLibrary('places') as google.maps.PlacesLibrary;
      if (!active || !canvas.current || !search.current) return;
      // The map is mounted at its final size before initialization, even before any search.
      const instance = new maps.Map(canvas.current, {
        center: overview, zoom: 5, mapTypeId: 'hybrid', streetViewControl: false,
        fullscreenControl: true, mapTypeControl: true, gestureHandling: 'cooperative',
        clickableIcons: false,
      });
      map.current = instance;
      tileTimer.current = setTimeout(() => {
        if (active) setMapProblem('Map imagery has not loaded. Check your connection and reload, or enter project coordinates below.');
      }, 20000);
      listeners.push(instance.addListener('tilesloaded', () => {
        clearTimeout(tileTimer.current);
        if (active && !authRejected) {setMapProblem('');setTilesReady(true);}
      }));
      resize = new ResizeObserver(() => {
        const center = instance.getCenter();
        maps.event.trigger(instance, 'resize');
        if (center) instance.setCenter(center);
      });
      resize.observe(canvas.current);
      marker.current = new maps.Circle({radius: 7, strokeColor: '#a85e30', strokeWeight: 2, fillColor: '#a85e30', fillOpacity: .65, clickable: false});
      autocomplete = new PlaceAutocompleteElement({includedRegionCodes: ['ph']});
      autocomplete.placeholder = 'Search an address, building or landmark';
      autocomplete.setAttribute('aria-label', 'Search for the solar project address or landmark');
      search.current.replaceChildren(autocomplete);
      listeners.push(instance.addListener('bounds_changed', () => {
        if (autocomplete) autocomplete.locationBias = instance.getBounds() || null;
      }));
      listeners.push(instance.addListener('click', (event: google.maps.MapMouseEvent) => {
        if (locked.current || !event.latLng) return;
        ++request.current;
        setReading(false);
        const point = event.latLng.toJSON();
        showPoint(point);
        setDraft({source: 'user', latitude: point.lat, longitude: point.lng, basis: pinBasis});
        setDescription('Project pin selected on the map.');
        setError('');
      }));
      autocomplete.addEventListener('gmp-select', async event => {
        if (locked.current) return;
        const current = ++request.current;
        setDraft(null);
        setReading(true);
        setError('');
        try {
          const place = (event as google.maps.places.PlacePredictionSelectEvent).placePrediction.toPlace();
          // These Essentials fields locate the site without photos/reviews or a Pro displayName request.
          await place.fetchFields({fields: ['id', 'location', 'formattedAddress']});
          if (!active || request.current !== current) return;
          if (!place.location || !place.id) throw new Error('This result has no map position. Choose another result or place a pin.');
          showPoint(place.location.toJSON(), false);
          resolvedPlace.current = {id: place.id, point: place.location.toJSON(), description: place.formattedAddress || 'Selected Google Maps place'};
          setDraft({source: 'google_places', place_id: place.id});
          setDescription(place.formattedAddress || 'Selected Google Maps place');
        } catch (cause) {
          if (active && request.current === current) setError(cause instanceof Error ? cause.message : 'The place could not be located. Try again.');
        } finally {
          if (active && request.current === current) setReading(false);
        }
      });
      autocomplete.addEventListener('gmp-error', () => {
        if (active) setError('Place search failed. Check Places API (New), billing and website restrictions, or enter coordinates.');
      });
      setReady(true);
    }).catch(cause => {
      if (active) setLoadError(cause instanceof Error ? cause.message : 'The map could not load. Retry or enter coordinates.');
    });
    return () => {
      active = false;
      clearTimeout(tileTimer.current);
      resize?.disconnect();
      window.removeEventListener('autoplan-maps-auth-error', authFailed);
      ++request.current;
      listeners.forEach(listener => listener.remove());
      marker.current?.setMap(null);
      marker.current = null;
      map.current = null;
      autocomplete?.remove();
    };
  }, [retry]);

  useEffect(() => {
    if (search.current) search.current.inert = disabled;
    map.current?.setOptions({draggable: !disabled});
  }, [disabled, ready]);

  useEffect(() => {
    const current = ++request.current;
    setDraft(value);
    setReading(false);
    if (!value) {
      marker.current?.setMap(null);
      setLatitude('');
      setLongitude('');
      setDescription('No project location selected.');
      return;
    }
    if (value.source === 'user') {
      showPoint({lat: value.latitude, lng: value.longitude});
      setDescription('User-selected project coordinates.');
      return;
    }
    if (!ready) {
      setDescription('Saved place. Connect to Google Maps to view its location.');
      return;
    }
    if (resolvedPlace.current?.id === value.place_id) {
      setLatitude('');setLongitude('');
      if (!marker.current?.getCenter()?.equals(resolvedPlace.current.point)) showPoint(resolvedPlace.current.point, false);
      setDescription(resolvedPlace.current.description);
      return;
    }
    setReading(true);
    // Only the Place ID is saved. Resolve coordinates/address live rather than storing provider content.
    const place = new google.maps.places.Place({id: value.place_id});
    void place.fetchFields({fields: ['location', 'formattedAddress']}).then(() => {
      if (request.current !== current) return;
      if (!place.location) throw new Error('The saved place has no map position. Search again or enter coordinates.');
      showPoint(place.location.toJSON(), false);
      resolvedPlace.current = {id: value.place_id, point: place.location.toJSON(), description: place.formattedAddress || 'Saved Google Maps place'};
      setDescription(place.formattedAddress || 'Saved Google Maps place');
    }).catch(cause => {
      if (request.current === current) setError(cause instanceof Error ? cause.message : 'The saved location could not be loaded. Search again.');
    }).finally(() => {if (request.current === current) setReading(false);});
    return () => {++request.current;};
  }, [valueKey, ready]);

  const previewCoordinates = () => {
    if (!latitude.trim() || !longitude.trim()) {
      setError('Enter both latitude and longitude.');
      return;
    }
    const lat = Number(latitude), lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setError('Latitude must be between −90 and 90; longitude must be between −180 and 180.');
      return;
    }
    ++request.current;
    setReading(false);
    setDraft({source: 'user', latitude: lat, longitude: lng, basis: pinBasis});
    showPoint({lat, lng});
    setDescription('User-entered project coordinates.');
    setError('');
  };

  return <section className="site-location planning-content" aria-label="Solar project location">
    <h2>Find the solar project site</h2>
    <p>Search an address or landmark, then check the location. You can also click the map to place a project pin.</p>
    <div className="site-location-search" ref={search} />
    <div className="site-location-map-frame">
      <div ref={canvas} className="site-location-map" aria-label="Project location map" />
      {(!ready || !tilesReady || mapProblem) && <div className="site-location-placeholder" role="status">{loadError || mapProblem ? 'Map unavailable. You can enter coordinates below.' : ready ? 'Loading map imagery…' : 'Loading Google Maps…'}</div>}
    </div>
    {loadError && <div className="site-location-error" role="alert"><p>{loadError}</p><button type="button" disabled={disabled} onClick={() => setRetry(retry + 1)}>Retry map</button></div>}
    {error && <div className="site-location-error" role="alert"><p>{error}</p></div>}
    {mapProblem && <div className="site-location-error" role="alert"><p>{mapProblem}</p><button type="button" disabled={disabled} onClick={() => window.location.reload()}>Reload map</button></div>}
    <p className="site-location-selection" aria-live="polite">{reading ? 'Locating the selected place…' : description}</p>
    <details className="site-location-coordinates" open={!!loadError || !!mapProblem}>
      <summary>Enter project coordinates</summary>
      <div className="site-location-fields">
        <label className="planning-field"><span>Latitude</span><input type="number" step="any" min="-90" max="90" value={latitude} disabled={disabled} onChange={event => {++request.current;setReading(false);setLatitude(event.target.value);setDraft(null);}} /></label>
        <label className="planning-field"><span>Longitude</span><input type="number" step="any" min="-180" max="180" value={longitude} disabled={disabled} onChange={event => {++request.current;setReading(false);setLongitude(event.target.value);setDraft(null);}} /></label>
        <button type="button" disabled={disabled} onClick={previewCoordinates}>Preview coordinates</button>
      </div>
    </details>
    <div className="planning-actions">
      <button type="button" className="agent-primary-button" disabled={disabled || reading || !draft} onClick={() => onSave(draft)}>{editing ? 'Use location in this edit' : 'Save location candidate'}</button>
      {value && <button type="button" disabled={disabled || reading} onClick={() => onSave(null)}>Remove location</button>}
    </div>
    <p className="site-location-limits">A location pin is a project reference. Roof dimensions, shading, solar yield and structural suitability need separate inputs and review.</p>
  </section>;
}
