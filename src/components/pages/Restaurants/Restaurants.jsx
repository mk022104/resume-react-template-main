import React, { useCallback, useEffect, useState } from 'react';
import { getBrowserLocation } from '../../common/browserLocation';
import './Restaurants.css';

const DEFAULT_RADIUS_MILES = 5;
const RADIUS_OPTIONS = [1, 3, 5, 10, 20, 30];
const LOCATION_OPTIONS = {
  forceRefresh: true,
  enableHighAccuracy: false,
  maximumAge: 300000,
  timeout: 10000,
};

const requestRestaurants = async (coordinates, radiusMiles, signal) => {
  const response = await fetch('/api/restaurants', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...coordinates, radiusMiles }),
    signal,
  });
  const contentType = response.headers?.get('content-type') || '';
  if (contentType.toLowerCase().includes('text/html')) {
    throw new Error(
      'The restaurant service returned a web page instead of JSON. Verify the API function is deployed.'
    );
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || 'Restaurants could not be loaded.');
  }
  if (Array.isArray(data)) {
    return { restaurants: data, location: coordinates };
  }
  return {
    restaurants: Array.isArray(data?.restaurants) ? data.restaurants : [],
    location: data?.location || coordinates,
  };
};

const requestRestaurantRoute = async (origin, destination) => {
  const response = await fetch('/api/restaurant-route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin, destination }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || 'Directions could not be loaded.');
  }
  return data;
};

const getLocationError = (error) => {
  if (error.code === 1) {
    return 'Location access is blocked. Allow location access or enter coordinates below.';
  }
  if (error.code === 3) {
    return 'Your location took too long to respond. Enter coordinates below or try again.';
  }
  return 'We could not determine your location. Enter coordinates below or try again.';
};

const formatRating = (rating, count) => {
  if (!Number.isFinite(rating)) return 'No ratings yet';
  return `${rating.toFixed(1)} · ${count.toLocaleString()} review${count === 1 ? '' : 's'}`;
};

const formatDistance = (meters) =>
  Number.isFinite(meters) ? `${(meters / 1609.344).toFixed(1)} mi` : 'Distance unavailable';

const formatDuration = (seconds) => {
  if (!Number.isFinite(seconds)) return 'Time unavailable';
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes >= 60
    ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min`
    : `${minutes} min`;
};

const RestaurantCard = ({ restaurant, origin, route, routeError, isLoadingRoute, onRouteRequest }) => (
  <article className="restaurant-card">
    <div className="restaurant-card-icon" aria-hidden="true">
      🍽️
    </div>
    <div className="restaurant-card-content">
      <div className="restaurant-card-heading">
        <div>
          <h2>{restaurant.name}</h2>
          <p className="restaurant-card-address">{restaurant.address || 'Address unavailable'}</p>
        </div>
        {restaurant.priceLevel ? (
          <span className="restaurant-price" aria-label={`Price level ${restaurant.priceLevel}`}>
            {restaurant.priceLevel}
          </span>
        ) : null}
      </div>
      <div className="restaurant-card-meta">
        <span aria-label={`Rating ${formatRating(restaurant.rating, restaurant.userRatingCount)}`}>
          ★ {formatRating(restaurant.rating, restaurant.userRatingCount)}
        </span>
        {restaurant.openNow !== null ? (
          <span className={restaurant.openNow ? 'restaurant-open' : 'restaurant-closed'}>
            {restaurant.openNow ? 'Open now' : 'Closed now'}
          </span>
        ) : null}
      </div>
      <div className="restaurant-card-actions">
        <button
          type="button"
          onClick={() => onRouteRequest(restaurant)}
          disabled={isLoadingRoute || !origin}
        >
          {isLoadingRoute ? 'Loading route…' : 'Get directions'}
        </button>
        {restaurant.googleMapsUri ? (
          <a href={restaurant.googleMapsUri} target="_blank" rel="noreferrer">
            View on Google Maps
          </a>
        ) : null}
        {restaurant.websiteUri ? (
          <a href={restaurant.websiteUri} target="_blank" rel="noreferrer">
            Website
          </a>
        ) : null}
        {restaurant.phone ? <a href={`tel:${restaurant.phone}`}>Call</a> : null}
      </div>
      {route ? (
        <p className="restaurant-route-summary">
          {formatDistance(route.distanceMeters)} · {formatDuration(route.travelTimeSeconds)}
          {route.trafficDelaySeconds > 0 ? ' with current traffic' : ''}
        </p>
      ) : null}
      {routeError ? <p className="restaurant-route-error" role="alert">{routeError}</p> : null}
    </div>
  </article>
);

const Restaurants = () => {
  const [status, setStatus] = useState('locating');
  const [coordinates, setCoordinates] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [radiusMiles, setRadiusMiles] = useState(DEFAULT_RADIUS_MILES);
  const [errorMessage, setErrorMessage] = useState('');
  const [manualLatitude, setManualLatitude] = useState('');
  const [manualLongitude, setManualLongitude] = useState('');
  const [manualError, setManualError] = useState('');
  const [routesByRestaurantId, setRoutesByRestaurantId] = useState({});
  const [routeErrorsByRestaurantId, setRouteErrorsByRestaurantId] = useState({});
  const [loadingRouteId, setLoadingRouteId] = useState(null);

  const searchRestaurants = useCallback(async (nextCoordinates, nextRadius = DEFAULT_RADIUS_MILES) => {
    setCoordinates(nextCoordinates);
    setStatus('loading');
    setErrorMessage('');
    try {
      const results = await requestRestaurants(nextCoordinates, nextRadius);
      setRestaurants(results.restaurants);
      setCoordinates(results.location || nextCoordinates);
      setStatus('ready');
    } catch (error) {
      if (error.name === 'AbortError') return;
      setErrorMessage(error.message);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    getBrowserLocation(LOCATION_OPTIONS)
      .then((location) => {
        if (active) searchRestaurants(location, DEFAULT_RADIUS_MILES);
      })
      .catch((error) => {
        if (!active) return;
        setErrorMessage(
          error.message === 'Browser location is unavailable.'
            ? 'Location is not available in this browser.'
            : getLocationError(error)
        );
        setStatus('error');
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [searchRestaurants]);

  const handleRadiusChange = (event) => {
    const nextRadius = Number(event.target.value);
    setRadiusMiles(nextRadius);
    if (coordinates) searchRestaurants(coordinates, nextRadius);
  };

  const handleManualSearch = (event) => {
    event.preventDefault();
    const latitude = Number(manualLatitude);
    const longitude = Number(manualLongitude);
    if (
      !manualLatitude.trim() ||
      !manualLongitude.trim() ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      setManualError('Enter a latitude from -90 to 90 and longitude from -180 to 180.');
      return;
    }
    setManualError('');
    searchRestaurants({ latitude, longitude }, radiusMiles);
  };

  const handleRouteRequest = async (restaurant) => {
    if (
      !coordinates ||
      !Number.isFinite(restaurant.latitude) ||
      !Number.isFinite(restaurant.longitude)
    ) return;
    setLoadingRouteId(restaurant.id);
    setRouteErrorsByRestaurantId((current) => ({ ...current, [restaurant.id]: '' }));
    try {
      const route = await requestRestaurantRoute(coordinates, {
        latitude: restaurant.latitude,
        longitude: restaurant.longitude,
      });
      setRoutesByRestaurantId((current) => ({ ...current, [restaurant.id]: route }));
    } catch (error) {
      setRouteErrorsByRestaurantId((current) => ({
        ...current,
        [restaurant.id]: error.message,
      }));
    } finally {
      setLoadingRouteId(null);
    }
  };

  return (
    <section className="restaurants-page" aria-labelledby="restaurants-title">
      <header className="restaurants-heading">
        <div>
          <p className="restaurants-eyebrow">DISCOVER LOCAL FLAVORS</p>
          <h1 id="restaurants-title">Find a table nearby.</h1>
          <p className="restaurants-subtitle">
            Explore restaurants near you with ratings, price levels, opening status, and directions.
          </p>
        </div>
        <label className="restaurants-radius-control" htmlFor="restaurant-radius">
          Search radius
          <select
            id="restaurant-radius"
            value={radiusMiles}
            onChange={handleRadiusChange}
            disabled={status === 'locating' || status === 'loading'}
          >
            {RADIUS_OPTIONS.map((miles) => (
              <option value={miles} key={miles}>{miles} miles</option>
            ))}
          </select>
        </label>
      </header>

      <p className="restaurants-attribution">
        Restaurant details and location data are provided by TomTom. Results may vary by location and availability.
      </p>
      {coordinates ? (
        <p className="restaurants-location" aria-live="polite">
          Using your browser location: {coordinates.latitude.toFixed(5)},{' '}
          {coordinates.longitude.toFixed(5)}
        </p>
      ) : null}

      {status === 'locating' || status === 'loading' ? (
        <div className="restaurants-message" role="status" aria-live="polite">
          <span className="restaurants-spinner" aria-hidden="true" />
          <p>{status === 'locating' ? 'Finding your location…' : 'Finding restaurants nearby…'}</p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="restaurants-error" role="alert">
          <h2>Restaurants are not available yet</h2>
          <p>{errorMessage}</p>
          <button type="button" onClick={() => window.location.reload()}>Try again</button>
          <form className="restaurants-manual-form" onSubmit={handleManualSearch}>
            <h3>Search with coordinates</h3>
            <div className="restaurants-manual-fields">
              <label>Latitude<input type="number" inputMode="decimal" value={manualLatitude} onChange={(event) => setManualLatitude(event.target.value)} /></label>
              <label>Longitude<input type="number" inputMode="decimal" value={manualLongitude} onChange={(event) => setManualLongitude(event.target.value)} /></label>
            </div>
            {manualError ? <p className="restaurants-form-error">{manualError}</p> : null}
            <button type="submit">Search this area</button>
          </form>
        </div>
      ) : null}

      {status === 'ready' && restaurants.length === 0 ? (
        <div className="restaurants-message"><p>No restaurants were found in this area. Try a wider radius.</p></div>
      ) : null}

      {restaurants.length > 0 ? (
        <div className="restaurants-results" aria-live="polite">
          <div className="restaurants-results-heading">
            <h2>Restaurants near you</h2>
            <span>{restaurants.length} found</span>
          </div>
          <div className="restaurants-grid">
            {restaurants.map((restaurant) => (
              <RestaurantCard
                key={restaurant.id}
                restaurant={restaurant}
                origin={coordinates}
                route={routesByRestaurantId[restaurant.id]}
                routeError={routeErrorsByRestaurantId[restaurant.id]}
                isLoadingRoute={loadingRouteId === restaurant.id}
                onRouteRequest={handleRouteRequest}
              />
            ))}
          </div>
          <p className="restaurants-provider-attribution">Powered by TomTom</p>
        </div>
      ) : null}
    </section>
  );
};

export default Restaurants;
