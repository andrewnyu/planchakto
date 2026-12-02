export type SiteLocation =
  | {source: 'google_places'; place_id: string}
  | {source: 'user'; latitude: number; longitude: number; basis: string};

let loading: Promise<typeof google.maps> | undefined;

export function loadGoogleMaps(): Promise<typeof google.maps> {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    let script: HTMLScriptElement | undefined;
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      delete window.autoplanMapsReady;
      if (error) {
        if (window.gm_authFailure === authFailure) window.gm_authFailure = previousAuthFailure;
        script?.remove();
        reject(error);
      } else resolve(google.maps);
    };
    const previousAuthFailure = window.gm_authFailure;
    const authFailure = () => {
      window.dispatchEvent(new Event('autoplan-maps-auth-error'));
      finish(new Error('Google Maps rejected the browser key. Check billing, enabled APIs and allowed website addresses, then reload.'));
    };
    window.gm_authFailure = authFailure;
    const timer = window.setTimeout(() => finish(new Error('Google Maps took too long to load. Check your connection and retry.')), 25000);
    window.autoplanMapsReady = () => finish();
    void fetch('/api/planning/maps-config', {cache: 'no-store'})
      .then(async response => {
        if (!response.ok) throw new Error('The map configuration could not be loaded. Retry or enter coordinates.');
        const config: {api_key: string | null} = await response.json();
        if (settled) return;
        if (!config.api_key) throw new Error('Place search is unavailable. Configure the Google Maps browser key or enter coordinates below.');
        script = document.createElement('script');
        const params = new URLSearchParams({key: config.api_key, loading: 'async', callback: 'autoplanMapsReady', v: 'weekly', region: 'PH', language: 'en'});
        script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
        script.async = true;
        script.onerror = () => finish(new Error('Google Maps could not load. Check your connection or browser blocking settings and retry.'));
        document.head.appendChild(script);
      })
      .catch(error => finish(error instanceof Error ? error : new Error('Google Maps could not load. Retry.')));
  });
  // Permit a later explicit retry after network/configuration failures.
  void loading.catch(() => {loading = undefined;});
  return loading;
}

declare global {
  interface Window {
    autoplanMapsReady?: () => void;
    gm_authFailure?: () => void;
  }
}
