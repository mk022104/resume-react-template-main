import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getBrowserLocation, getStoredLocation } from '../../common/browserLocation';
import './Restaurants.css';

const DEFAULT_RADIUS_MILES = 5;
const RADIUS_OPTIONS = [1, 3, 5, 10, 20, 30];
const FOOD_CATEGORIES = [
  { id: 'all', label: 'All restaurants', terms: [] },
  { id: 'pizza', label: 'Pizza', terms: ['pizza'] },
  { id: 'indian', label: 'Indian', terms: ['indian'] },
  { id: 'american', label: 'American', terms: ['american', 'hamburger', 'burger'] },
  { id: 'mexican', label: 'Mexican', terms: ['mexican', 'taco'] },
  { id: 'chinese', label: 'Chinese', terms: ['chinese'] },
  { id: 'italian', label: 'Italian', terms: ['italian'] },
  { id: 'ice-cream', label: 'Ice cream', terms: ['ice cream', 'ice_cream', 'gelato', 'dessert'] },
  { id: 'cafe', label: 'Café', terms: ['cafe', 'coffee'] },
  { id: 'fast-food', label: 'Fast food', terms: ['fast food', 'fast_food'] },
];
const LOCATION_OPTIONS = {
  forceRefresh: true,
  enableHighAccuracy: false,
  maximumAge: 300000,
  timeout: 10000,
};

const requestRestaurants = async (coordinates, radiusMiles, signal, offset = 0) => {
  const response = await fetch('/api/restaurants', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...coordinates, radiusMiles, offset }),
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
    return {
      restaurants: data.map(normalizeRestaurantCoordinates),
      location: coordinates,
      pagination: { offset, limit: data.length, totalResults: null, hasMore: false, nextOffset: null },
    };
  }
  return {
    restaurants: Array.isArray(data?.restaurants)
      ? data.restaurants.map(normalizeRestaurantCoordinates)
      : [],
    location: normalizeLocation(data?.location || coordinates),
    pagination: data?.pagination || {
      offset,
      limit: data?.restaurants?.length || 0,
      totalResults: null,
      hasMore: false,
      nextOffset: null,
    },
  };
};

const normalizeLocation = (location) => ({
  ...location,
  latitude: Number(location?.latitude),
  longitude: Number(location?.longitude),
});

const normalizeRestaurantCoordinates = (restaurant) => ({
  ...restaurant,
  latitude: Number(restaurant?.latitude),
  longitude: Number(restaurant?.longitude),
});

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

const requestAddressLocation = async (query) => {
  const response = await fetch('/api/restaurants', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'geocode', query }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Address could not be found.');
  const location = data?.location || data?.result?.location || data?.position || data;
  if (
    !location ||
    !Number.isFinite(Number(location.latitude ?? location.lat)) ||
    !Number.isFinite(Number(location.longitude ?? location.lon ?? location.lng))
  ) {
    throw new Error('The address service returned no usable coordinates.');
  }
  return {
    address: location.address || data?.address || query,
    latitude: Number(location.latitude ?? location.lat),
    longitude: Number(location.longitude ?? location.lon ?? location.lng),
  };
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

const formatOpeningTime = (value) => {
  const [hoursText, minutesText] = String(value || '').split(':');
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return value || 'Time unavailable';

  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 || 12;
  return `${displayHours}:${String(minutes).padStart(2, '0')} ${period}`;
};

const getGoogleMapsDirectionsUrl = (origin, restaurant) => {
  if (
    !origin ||
    !Number.isFinite(Number(origin.latitude)) ||
    !Number.isFinite(Number(origin.longitude)) ||
    !Number.isFinite(Number(restaurant.latitude)) ||
    !Number.isFinite(Number(restaurant.longitude))
  ) {
    return restaurant.googleMapsUri || '';
  }

  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('origin', `${origin.latitude},${origin.longitude}`);
  url.searchParams.set('destination', `${restaurant.latitude},${restaurant.longitude}`);
  url.searchParams.set('travelmode', 'driving');
  return url.toString();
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
        {Number.isFinite(restaurant.distanceMeters) ? (
          <span>{formatDistance(restaurant.distanceMeters)} away</span>
        ) : null}
        <span aria-label={`Rating ${formatRating(restaurant.rating, restaurant.userRatingCount)}`}>
          {restaurant.rating ? `★ ${formatRating(restaurant.rating, restaurant.userRatingCount)}` : 'Restaurant'}
        </span>
        {restaurant.openNow !== null ? (
          <span className={restaurant.openNow ? 'restaurant-open' : 'restaurant-closed'}>
            {restaurant.openNow ? 'Open now' : 'Closed now'}
          </span>
        ) : null}
      </div>
      {restaurant.types?.length || restaurant.brands?.length ? (
        <div className="restaurant-tags">
          {[...(restaurant.brands || []), ...(restaurant.types || [])].slice(0, 3).map((tag) => (
            <span key={tag}>{tag.replace(/_/g, ' ')}</span>
          ))}
        </div>
      ) : null}
      <div className="restaurant-card-actions">
        <button
          type="button"
          onClick={() => onRouteRequest(restaurant)}
          disabled={isLoadingRoute || !origin}
        >
          {isLoadingRoute ? 'Loading route…' : 'Get directions'}
        </button>
        {getGoogleMapsDirectionsUrl(origin, restaurant) ? (
          <a
            href={getGoogleMapsDirectionsUrl(origin, restaurant)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open directions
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
      {restaurant.hours?.length ? (
        <details className="restaurant-hours">
          <summary>Opening hours</summary>
          <ul>
            {restaurant.hours.map((hours) => (
              <li key={`${restaurant.id}-${hours.date}`}>
                {hours.date}: {formatOpeningTime(hours.start)} – {formatOpeningTime(hours.end)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  </article>
);

const Restaurants = () => {
  const [status, setStatus] = useState('locating');
  const [coordinates, setCoordinates] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [radiusMiles, setRadiusMiles] = useState(DEFAULT_RADIUS_MILES);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [errorMessage, setErrorMessage] = useState('');
  const [manualError, setManualError] = useState('');
  const [addressQuery, setAddressQuery] = useState('');
  const [locationSource, setLocationSource] = useState('browser');
  const [routesByRestaurantId, setRoutesByRestaurantId] = useState({});
  const [routeErrorsByRestaurantId, setRouteErrorsByRestaurantId] = useState({});
  const [loadingRouteId, setLoadingRouteId] = useState(null);
  const [pagination, setPagination] = useState({
    offset: 0,
    limit: 20,
    totalResults: 0,
    hasMore: false,
    nextOffset: null,
  });
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const radiusMilesRef = useRef(DEFAULT_RADIUS_MILES);
  const searchControllerRef = useRef(null);
  const loadMoreControllerRef = useRef(null);

  const searchRestaurants = useCallback(async (nextCoordinates, nextRadius = DEFAULT_RADIUS_MILES) => {
    searchControllerRef.current?.abort();
    const controller = new AbortController();
    searchControllerRef.current = controller;
    setCoordinates(nextCoordinates);
    setStatus('loading');
    setErrorMessage('');
    setSelectedCategory('all');
    try {
      const results = await requestRestaurants(nextCoordinates, nextRadius, controller.signal, 0);
      setRestaurants(Array.isArray(results?.restaurants) ? results.restaurants : []);
      setCoordinates(normalizeLocation(results?.location || nextCoordinates));
      setPagination(results?.pagination || {
        offset: 0,
        limit: 20,
        totalResults: null,
        hasMore: false,
        nextOffset: null,
      });
      setStatus('ready');
    } catch (error) {
      if (error.name === 'AbortError') return;
      setErrorMessage(error.message);
      setStatus('error');
    } finally {
      if (searchControllerRef.current === controller) {
        searchControllerRef.current = null;
      }
    }
  }, []);

  const loadBrowserLocation = useCallback(async () => {
    setStatus('locating');
    setErrorMessage('');
    try {
      const location = await getBrowserLocation(LOCATION_OPTIONS);
      setLocationSource('browser');
      await searchRestaurants(location, radiusMilesRef.current);
    } catch (error) {
      const savedLocation = getStoredLocation();
      if (savedLocation) {
        setLocationSource('saved');
        setErrorMessage('Browser location was unavailable. Using your saved location.');
        await searchRestaurants(savedLocation, radiusMilesRef.current);
        return;
      }
      setErrorMessage(
        error.message === 'Browser location is unavailable.'
          ? 'Location is not available in this browser.'
          : getLocationError(error)
      );
      setStatus('needs-location');
    }
  }, [searchRestaurants]);

  const loadMoreRestaurants = useCallback(async () => {
    if (!coordinates || !pagination.hasMore || isLoadingMore) return;

    loadMoreControllerRef.current?.abort();
    const controller = new AbortController();
    loadMoreControllerRef.current = controller;
    setIsLoadingMore(true);
    try {
      const results = await requestRestaurants(
        coordinates,
        radiusMiles,
        controller.signal,
        pagination.nextOffset ?? pagination.offset + pagination.limit
      );
      const nextRestaurants = Array.isArray(results?.restaurants)
        ? results.restaurants
        : [];
      setRestaurants((current) => [...current, ...nextRestaurants]);
      setPagination(results?.pagination || pagination);
    } catch (error) {
      if (error.name !== 'AbortError') setErrorMessage(error.message);
    } finally {
      if (loadMoreControllerRef.current === controller) {
        loadMoreControllerRef.current = null;
      }
      setIsLoadingMore(false);
    }
  }, [coordinates, isLoadingMore, pagination, radiusMiles]);

  useEffect(() => {
    loadBrowserLocation();
    return () => {
      searchControllerRef.current?.abort();
      loadMoreControllerRef.current?.abort();
    };
  }, [loadBrowserLocation]);

  const handleRadiusChange = (event) => {
    const nextRadius = Number(event.target.value);
    radiusMilesRef.current = nextRadius;
    setRadiusMiles(nextRadius);
    if (coordinates) searchRestaurants(coordinates, nextRadius);
  };

  const activeCategory = FOOD_CATEGORIES.find((category) => category.id === selectedCategory);
  const filteredRestaurants = activeCategory?.terms.length
    ? restaurants.filter((restaurant) => {
        const labels = [...(restaurant.types || []), ...(restaurant.brands || [])]
          .join(' ')
          .toLowerCase();
        return activeCategory.terms.some((term) => labels.includes(term));
      })
    : restaurants;

  const handleAddressSearch = async (event) => {
    event.preventDefault();
    if (!addressQuery.trim()) {
      setManualError('Enter a city, address, or ZIP code.');
      return;
    }
    setManualError('');
    setStatus('locating');
    try {
      const location = await requestAddressLocation(addressQuery);
      setLocationSource('address');
      setAddressQuery(location.address || addressQuery);
      await searchRestaurants(location, radiusMiles);
    } catch (error) {
      setManualError(error.message);
      setErrorMessage('We could not find that address. Try a nearby city or ZIP code.');
      setStatus('needs-location');
    }
  };

  const handleRouteRequest = async (restaurant) => {
    if (
      !coordinates ||
      !Number.isFinite(Number(restaurant.latitude)) ||
      !Number.isFinite(Number(restaurant.longitude))
    ) return;
    setLoadingRouteId(restaurant.id);
    setRouteErrorsByRestaurantId((current) => ({ ...current, [restaurant.id]: '' }));
    try {
      const route = await requestRestaurantRoute(coordinates, {
        latitude: Number(restaurant.latitude),
        longitude: Number(restaurant.longitude),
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
          Using {locationSource === 'saved' ? 'saved' : locationSource} location:{' '}
          {coordinates.address ? `${coordinates.address} · ` : ''}
          {coordinates.latitude.toFixed(5)},{' '}{coordinates.longitude.toFixed(5)}
        </p>
      ) : null}

      <div className="restaurant-category-filter" role="group" aria-label="Filter restaurants by food category">
        {FOOD_CATEGORIES.map((category) => (
          <button
            type="button"
            key={category.id}
            className={selectedCategory === category.id ? 'restaurant-category-button restaurant-category-button--active' : 'restaurant-category-button'}
            aria-pressed={selectedCategory === category.id}
            onClick={() => setSelectedCategory(category.id)}
            disabled={status === 'locating' || status === 'loading'}
          >
            {category.label}
          </button>
        ))}
      </div>

      {status === 'locating' || status === 'loading' ? (
        <div className="restaurants-message" role="status" aria-live="polite">
          <span className="restaurants-spinner" aria-hidden="true" />
          <p>{status === 'locating' ? 'Finding your location…' : 'Finding restaurants nearby…'}</p>
        </div>
      ) : null}

      {status === 'error' || status === 'needs-location' ? (
        <div className="restaurants-error" role="alert">
          <h2>Restaurants are not available yet</h2>
          <p>{errorMessage}</p>
          <button type="button" onClick={loadBrowserLocation}>Use browser location again</button>
          <form className="restaurants-address-form" onSubmit={handleAddressSearch}>
            <h3>Search by address</h3>
            <div className="restaurants-address-fields">
              <input
                type="text"
                value={addressQuery}
                onChange={(event) => setAddressQuery(event.target.value)}
                placeholder="City, address, or ZIP code"
                aria-label="Search by address"
              />
              <button type="submit">Find restaurants</button>
            </div>
          </form>
          {manualError ? <p className="restaurants-form-error">{manualError}</p> : null}
        </div>
      ) : null}

      {status === 'ready' && restaurants.length === 0 && !pagination.hasMore ? (
        <div className="restaurants-message"><p>No restaurants were found in this category. Try another category or a wider radius.</p></div>
      ) : null}

      {restaurants.length > 0 || pagination.hasMore ? (
        <div className="restaurants-results" aria-live="polite">
          <div className="restaurants-results-heading">
            <h2>Restaurants near you</h2>
            <span>{filteredRestaurants.length} found within {radiusMiles} miles</span>
          </div>
          {filteredRestaurants.length > 0 ? (
            <div className="restaurants-grid">
              {filteredRestaurants.map((restaurant) => (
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
          ) : (
            <div className="restaurants-message">
              <p>No matches in the loaded results. Load more to search farther through nearby restaurants.</p>
            </div>
          )}
          {pagination.hasMore ? (
            <button
              type="button"
              className="restaurants-load-more"
              onClick={loadMoreRestaurants}
              disabled={isLoadingMore}
            >
              {isLoadingMore ? 'Loading more restaurants…' : 'Load more restaurants'}
            </button>
          ) : null}
          <p className="restaurants-provider-attribution">Powered by TomTom</p>
        </div>
      ) : null}
    </section>
  );
};

export default Restaurants;
