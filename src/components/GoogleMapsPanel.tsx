import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMapsLibrary,
  useMap,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Navigation,
  Search,
  X,
  Crosshair,
  Route as RouteIcon,
  RefreshCw,
  AlertCircle,
  Clock,
  Milestone,
} from 'lucide-react';
import { soundFX } from '../utils/audioEffects';

interface GoogleMapsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
}

interface SelectedPlaceInfo {
  id?: string;
  displayName: string;
  formattedAddress?: string;
  location: google.maps.LatLngLiteral;
  rating?: number;
}

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
}

const DEFAULT_CENTER: google.maps.LatLngLiteral = { lat: 28.6139, lng: 77.209 };

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError')
  );
}

function useAdvancedMarkerRef() {
  const [marker, setMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const refCallback = useCallback(
    (m: google.maps.marker.AdvancedMarkerElement | null) => {
      setMarker(m);
    },
    []
  );
  return [refCallback, marker] as const;
}

interface MapsWorkspaceInnerProps {
  initialQuery?: string;
}

const MapsWorkspaceInner: React.FC<MapsWorkspaceInnerProps> = ({ initialQuery }) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const apiStatus = useApiLoadingStatus();

  const [searchInput, setSearchInput] = useState(initialQuery || '');
  const [suggestions, setSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [selectedPlace, setSelectedPlace] = useState<SelectedPlaceInfo | null>(null);
  const [userLocation, setUserLocation] = useState<google.maps.LatLngLiteral | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const [infoOpen, setInfoOpen] = useState(false);
  const [markerRef, markerInstance] = useAdvancedMarkerRef();

  const [travelMode, setTravelMode] = useState<google.maps.TravelModeString>('DRIVING');
  const [routeOriginText, setRouteOriginText] = useState('');
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [isRouting, setIsRouting] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const sessionTokenRef =
    useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastRouteKeyRef = useRef<string | null>(null);
  const inFlightRouteRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);
  const initialQueryRanRef = useRef<string>('');

  // Notify top-level quota handler if SDK fails to authenticate
  useEffect(() => {
    if (apiStatus === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [apiStatus]);

  // Sync incoming initialQuery from voice command
  useEffect(() => {
    if (initialQuery && initialQuery !== initialQueryRanRef.current) {
      setSearchInput(initialQuery);
    }
  }, [initialQuery]);

  // Debounced Places API (New) AutocompleteSuggestions
  const trimmedQuery = searchInput.trim();
  useEffect(() => {
    if (!placesLib) return;

    if (!trimmedQuery) {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setSearchError(null);
      setIsSearching(false);
      return;
    }

    const requestKey = trimmedQuery;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsSearching(true);
      setSearchError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmedQuery,
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions ?? []);
          setIsSearching(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsSearching(false);
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSearchError(
            err instanceof Error ? err.message : 'Place autocomplete failed.'
          );
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsSearching(false);
      }
    };
  }, [placesLib, trimmedQuery]);

  // If opened with an initialQuery from voice command, execute Place.searchByText once
  useEffect(() => {
    if (!placesLib || !map || !initialQuery) return;
    if (initialQueryRanRef.current === initialQuery) return;
    initialQueryRanRef.current = initialQuery;

    let cancelled = false;
    placesLib.Place.searchByText({
      textQuery: initialQuery,
      fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating'],
      maxResultCount: 1,
    })
      .then(({ places }) => {
        if (cancelled) return;
        const first = places?.[0];
        if (first?.location) {
          const loc = {
            lat: first.location.lat(),
            lng: first.location.lng(),
          };
          setSelectedPlace({
            id: first.id,
            displayName: first.displayName || initialQuery,
            formattedAddress: first.formattedAddress || undefined,
            location: loc,
            rating: typeof first.rating === 'number' ? first.rating : undefined,
          });
          setSuggestions([]);
          setInfoOpen(true);
          map.panTo(loc);
          map.setZoom(14);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError(
          err instanceof Error ? err.message : 'Place search failed.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, map, initialQuery]);

  // Cleanup polylines on unmount
  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  const handleSelectSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    setSearchError(null);
    try {
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'viewport'],
      });
      sessionTokenRef.current = null;
      if (place.location) {
        const loc = {
          lat: place.location.lat(),
          lng: place.location.lng(),
        };
        setSelectedPlace({
          id: place.id,
          displayName: place.displayName || suggestion.placePrediction.text.text,
          formattedAddress: place.formattedAddress || undefined,
          location: loc,
          rating: typeof place.rating === 'number' ? place.rating : undefined,
        });
        setSuggestions([]);
        setInfoOpen(true);
        if (map) {
          if (place.viewport) {
            map.fitBounds(place.viewport);
          } else {
            map.panTo(loc);
            map.setZoom(14);
          }
        }
        soundFX.play('receive');
      }
    } catch (err: unknown) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError(
        err instanceof Error ? err.message : 'Unable to fetch place details.'
      );
      soundFX.play('error');
    }
  };

  const handleTextSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!placesLib || !trimmedQuery) return;
    setIsSearching(true);
    setSearchError(null);
    try {
      const { places } = await placesLib.Place.searchByText({
        textQuery: trimmedQuery,
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating'],
        maxResultCount: 1,
      });
      const first = places?.[0];
      if (!first || !first.location) {
        setSearchError('No matching location found.');
        return;
      }
      const loc = {
        lat: first.location.lat(),
        lng: first.location.lng(),
      };
      setSelectedPlace({
        id: first.id,
        displayName: first.displayName || trimmedQuery,
        formattedAddress: first.formattedAddress || undefined,
        location: loc,
        rating: typeof first.rating === 'number' ? first.rating : undefined,
      });
      setSuggestions([]);
      setInfoOpen(true);
      if (map) {
        map.panTo(loc);
        map.setZoom(14);
      }
      soundFX.play('receive');
    } catch (err: unknown) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError(
        err instanceof Error ? err.message : 'Place search failed.'
      );
      soundFX.play('error');
    } finally {
      setIsSearching(false);
    }
  };

  const handleLocateUser = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setUserLocation(coords);
        setLocating(false);
        if (map) {
          map.panTo(coords);
          map.setZoom(14);
        }
        soundFX.play('receive');
      },
      (err) => {
        setLocating(false);
        setLocationError(err.message || 'Location access denied.');
        soundFX.play('error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleComputeRoute = async () => {
    if (!routesLib || !map || !selectedPlace) return;

    const originValue: string | google.maps.LatLngLiteral | null = routeOriginText.trim()
      ? routeOriginText.trim()
      : userLocation;

    if (!originValue) {
      setRouteError('Click "My Location" or enter a starting address for directions.');
      return;
    }

    const originKey =
      typeof originValue === 'string'
        ? originValue
        : `${originValue.lat},${originValue.lng}`;
    const destKey = `${selectedPlace.location.lat},${selectedPlace.location.lng}`;
    const requestKey = `${originKey}->${destKey}:${travelMode}`;

    if (lastRouteKeyRef.current === requestKey) return;
    lastRouteKeyRef.current = requestKey;

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    setIsRouting(true);
    setRouteError(null);
    setRouteSummary(null);

    try {
      const promise =
        inFlightRouteRef.current?.key === requestKey
          ? inFlightRouteRef.current.promise
          : routesLib.Route.computeRoutes({
              origin: originValue,
              destination: selectedPlace.location,
              travelMode,
              fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
            });

      inFlightRouteRef.current = { key: requestKey, promise };
      const { routes } = await promise;
      if (inFlightRouteRef.current?.key === requestKey) {
        inFlightRouteRef.current = null;
      }

      const primaryRoute = routes?.[0];
      if (!primaryRoute) {
        setRouteError('No route found between origin and destination.');
        return;
      }

      const newPolylines = primaryRoute.createPolylines();
      newPolylines.forEach((polyline: google.maps.Polyline) => {
        polyline.setOptions({
          strokeColor: '#06b6d4',
          strokeWeight: 6,
        });
        polyline.setMap(map);
      });
      polylinesRef.current = newPolylines;

      if (primaryRoute.viewport) {
        map.fitBounds(primaryRoute.viewport);
      }

      setRouteSummary({
        distanceMeters: primaryRoute.distanceMeters ?? 0,
        durationMillis: primaryRoute.durationMillis ?? 0,
      });
      soundFX.play('receive');
    } catch (err: unknown) {
      if (inFlightRouteRef.current?.key === requestKey) {
        inFlightRouteRef.current = null;
      }
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setRouteError(
        err instanceof Error ? err.message : 'Unable to calculate route.'
      );
      soundFX.play('error');
    } finally {
      setIsRouting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Locate Bar */}
      <form onSubmit={handleTextSearchSubmit} className="relative space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="maps-search-input"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search places, landmarks, or addresses..."
              className="w-full rounded-xl bg-gray-900 border border-cyan-500/30 focus:border-cyan-400 text-xs sm:text-sm text-cyan-100 pl-9 pr-3 py-2.5 outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isSearching || !trimmedQuery}
            className="px-3.5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-gray-950 font-tech font-bold text-xs shrink-0"
          >
            {isSearching ? '...' : 'SEARCH'}
          </button>

          <button
            type="button"
            onClick={handleLocateUser}
            disabled={locating}
            title="Use my current location"
            className="px-3 py-2.5 rounded-xl bg-gray-900 hover:bg-cyan-950 border border-cyan-500/40 text-cyan-300 text-xs font-tech flex items-center gap-1.5 shrink-0"
          >
            <Crosshair className={`w-4 h-4 ${locating ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">MY LOCATION</span>
          </button>
        </div>

        {/* Autocomplete Suggestions Dropdown */}
        {suggestions.length > 0 && (
          <ul className="rounded-xl bg-gray-950 border border-cyan-500/40 shadow-2xl divide-y divide-cyan-500/10 max-h-48 overflow-y-auto">
            {suggestions.map((sug) => {
              const pred = sug.placePrediction;
              if (!pred) return null;
              return (
                <li key={pred.placeId || pred.text.text}>
                  <button
                    type="button"
                    onClick={() => void handleSelectSuggestion(sug)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-cyan-950/60 text-xs text-cyan-100 flex items-center gap-2 transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="truncate">{pred.text.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </form>

      {(searchError || locationError) && (
        <div className="rounded-xl bg-red-950/60 border border-red-500/40 px-3 py-2 text-xs text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{searchError || locationError}</span>
        </div>
      )}

      {apiStatus === APILoadingStatus.FAILED && (
        <div className="rounded-xl bg-amber-950/60 border border-amber-500/40 px-3 py-2 text-xs text-amber-200">
          Google Maps JavaScript API could not load. Please check your network connection or API key.
        </div>
      )}

      {/* Interactive Map Viewport (explicit height per CF2) */}
      <div className="w-full h-[340px] sm:h-[400px] rounded-2xl overflow-hidden border border-cyan-500/40 relative bg-gray-900">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={DEFAULT_CENTER}
          defaultZoom={11}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          {userLocation && (
            <AdvancedMarker position={userLocation} title="Your Location">
              <Pin
                background="#10b981"
                borderColor="#047857"
                glyphColor="#ffffff"
              />
            </AdvancedMarker>
          )}

          {selectedPlace && (
            <>
              <AdvancedMarker
                ref={markerRef}
                position={selectedPlace.location}
                title={selectedPlace.displayName}
                onClick={() => setInfoOpen(true)}
              >
                <Pin
                  background="#06b6d4"
                  borderColor="#0e7490"
                  glyphColor="#030712"
                />
              </AdvancedMarker>

              {infoOpen && markerInstance && (
                <InfoWindow
                  anchor={markerInstance}
                  maxWidth={240}
                  onCloseClick={() => setInfoOpen(false)}
                >
                  <div className="text-gray-900 p-1 space-y-1">
                    <div className="font-bold text-xs">{selectedPlace.displayName}</div>
                    {selectedPlace.formattedAddress && (
                      <div className="text-[11px] text-gray-700">
                        {selectedPlace.formattedAddress}
                      </div>
                    )}
                    {typeof selectedPlace.rating === 'number' && (
                      <div className="text-[11px] font-semibold text-amber-600">
                        Rating: {selectedPlace.rating.toFixed(1)} / 5
                      </div>
                    )}
                  </div>
                </InfoWindow>
              )}
            </>
          )}
        </GoogleMap>
      </div>

      {/* Selected Place & Modern Routes API Controls */}
      {selectedPlace && (
        <div className="rounded-2xl bg-gray-900/80 border border-cyan-500/30 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-tech font-bold text-cyan-300">
                {selectedPlace.displayName}
              </div>
              {selectedPlace.formattedAddress && (
                <div className="text-xs text-cyan-100/75 mt-0.5">
                  {selectedPlace.formattedAddress}
                </div>
              )}
            </div>
            {typeof selectedPlace.rating === 'number' && (
              <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-500/40 text-amber-300 text-[11px] font-mono shrink-0">
                ★ {selectedPlace.rating.toFixed(1)}
              </span>
            )}
          </div>

          <div className="pt-2 border-t border-cyan-500/15 space-y-2.5">
            <div className="text-[11px] font-tech text-cyan-400 flex items-center gap-1.5">
              <RouteIcon className="w-3.5 h-3.5" />
              <span>COMPUTE ROUTE TO DESTINATION</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={routeOriginText}
                onChange={(e) => setRouteOriginText(e.target.value)}
                placeholder={
                  userLocation
                    ? 'Starting point (leave blank to use My Location)'
                    : 'Enter starting address or click My Location'
                }
                className="flex-1 rounded-xl bg-gray-950 border border-cyan-500/30 text-xs text-cyan-100 px-3 py-2 outline-none focus:border-cyan-400"
              />
              <select
                value={travelMode}
                onChange={(e) =>
                  setTravelMode(e.target.value as google.maps.TravelModeString)
                }
                className="rounded-xl bg-gray-950 border border-cyan-500/30 text-xs text-cyan-100 px-3 py-2 outline-none"
              >
                <option value="DRIVING">Driving</option>
                <option value="WALKING">Walking</option>
                <option value="TRANSIT">Transit</option>
                <option value="BICYCLING">Bicycling</option>
              </select>
              <button
                type="button"
                disabled={isRouting}
                onClick={handleComputeRoute}
                className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-gray-950 font-tech font-bold text-xs flex items-center justify-center gap-1.5 shrink-0"
              >
                {isRouting ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Navigation className="w-3.5 h-3.5" />
                )}
                <span>DIRECTIONS</span>
              </button>
            </div>

            {routeError && (
              <p className="text-xs text-amber-300">{routeError}</p>
            )}

            {routeSummary && (
              <div className="flex items-center gap-4 pt-1 text-xs font-mono text-emerald-300">
                <span className="flex items-center gap-1">
                  <Milestone className="w-3.5 h-3.5" />
                  {(routeSummary.distanceMeters / 1000).toFixed(2)} km
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {Math.max(1, Math.round(routeSummary.durationMillis / 60000))} mins
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const GoogleMapsPanel: React.FC<GoogleMapsPanelProps> = ({
  isOpen,
  onClose,
  initialQuery,
}) => {
  if (!isOpen) return null;

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm">
      <div
        id="google-maps-panel"
        className="w-full max-w-4xl rounded-2xl bg-gray-950 border border-cyan-500/40 p-4 sm:p-6 shadow-2xl space-y-4 text-cyan-100 max-h-[92vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-tech font-bold text-sm sm:text-base text-cyan-300 tracking-wider">
                GOOGLE MAPS SATELLITE HUD
              </h2>
              <p className="text-[11px] font-mono text-cyan-500/70">
                PLACES SEARCH • ADVANCED MARKERS • ROUTES
              </p>
            </div>
          </div>

          <button
            id="close-maps-panel-btn"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400 transition-colors"
            title="Close Google Maps HUD"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!apiKey ? (
          <div className="rounded-xl bg-amber-950/50 border border-amber-500/40 p-4 text-xs text-amber-200">
            VITE_GOOGLE_MAPS_API_KEY is not configured in the environment. Please add your Google Maps Platform API key in Settings &gt; Secrets.
          </div>
        ) : (
          <APIProvider
            apiKey={apiKey}
            libraries={['places', 'routes', 'marker']}
            language="en"
            region="IN"
          >
            <MapsWorkspaceInner initialQuery={initialQuery} />
          </APIProvider>
        )}
      </div>
    </div>
  );
};
