import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getBrowserLocation } from '../../common/browserLocation';
import './Places.css';

const DEFAULT_RADIUS_MILES = 1;
const METERS_PER_MILE = 1609.344;
const RADIUS_OPTIONS_MILES = [1, 10, 15, 20, 30, 40, 50, 60, 100];

const CATEGORIES = [
  { id: 'all', label: 'All places' },
  { id: 'gas-stations', label: 'Gas Stations', terms: [] },
  { id: 'groceries', label: 'Groceries', terms: [] },
  { id: 'movies', label: 'Movies & showtimes', terms: [] },
  {
    id: 'attractions',
    label: 'Attractions',
    terms: ['attraction', 'tourist', 'sight', 'architecture', 'cultural'],
  },
  {
    id: 'theaters',
    label: 'Theaters',
    terms: ['theatre', 'theater', 'cinema'],
  },
  { id: 'parks', label: 'Parks', terms: ['park'] },
  { id: 'museums', label: 'Museums', terms: ['museum'] },
  {
    id: 'monuments',
    label: 'Monuments',
    terms: ['monument', 'memorial', 'historic'],
  },
  {
    id: 'hindu-temples',
    label: 'Hindu Temples',
    terms: ['hindu_temples'],
  },
  { id: 'churches', label: 'Churches', terms: ['churches'] },
  { id: 'beaches', label: 'Beaches', terms: ['beach'] },
  {
    id: 'nature',
    label: 'Nature',
    terms: ['natural', 'nature', 'park', 'forest', 'waterfall', 'mountain', 'lake'],
  },
  {
    id: 'viewpoints',
    label: 'Viewpoints',
    terms: ['view_point', 'viewpoint', 'observation_point'],
  },
];

const GROCERY_SUBCATEGORIES = [
  'Online Grocery Stores',
  'Bakeries & Specialty Food Stores',
  'Discount Grocery Stores',
  'Wholesale & Bulk Grocery Stores',
  'Organic & Health Food Stores',
  'Ethnic & International Grocery Stores',
  'Supermarkets',
  'Convenience Stores',
  'Fruit & Vegetable Stores',
  'Meat & Seafood Stores',
];

const MOVIE_LANGUAGES = [
  'all', 'English', 'Spanish', 'Hindi', 'Telugu', 'Tamil', 'Malayalam',
  'Kannada', 'Bengali', 'Marathi', 'Punjabi', 'Korean', 'Japanese', 'Chinese', 'French',
];

const getTomorrowDate = () => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const month = String(tomorrow.getMonth() + 1).padStart(2, '0');
  const day = String(tomorrow.getDate()).padStart(2, '0');
  return `${tomorrow.getFullYear()}-${month}-${day}`;
};

const LOCATION_OPTIONS = {
  enableHighAccuracy: false,
  maximumAge: 300000,
  timeout: 10000,
};

const getLocationError = (error) => {
  if (error.code === 1) {
    return 'Location access is blocked. Allow location access in your browser settings or enter coordinates below.';
  }
  if (error.code === 3) {
    return 'Your location took too long to respond. Enter latitude and longitude below or try again.';
  }
  return 'We could not determine your location. Check your browser settings or enter coordinates below.';
};

const requestPlaces = async (action, values, signal) => {
  const response = await fetch('/api/places', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...values }),
    signal,
  });
  const contentType = response.headers?.get('content-type') || '';
  if (contentType.toLowerCase().includes('text/html')) {
    throw new Error(
      'The Places API returned a web page instead of JSON. Locally, run `npm run netlify:dev`; on Netlify, verify the Places function is deployed.'
    );
  }

  let data;
  try {
    // Read as text first so a proxy/serverless timeout page (often plain text)
    // cannot leak a confusing JSON.parse SyntaxError into the Places UI.
    const responseBody = typeof response.text === 'function'
      ? await response.text()
      : JSON.stringify(await response.json());
    try {
      data = JSON.parse(responseBody);
    } catch (error) {
      if (/timeout(?:error)?|timed out/i.test(responseBody)) {
        throw new Error('The Places service timed out. Please try again in a moment.');
      }
      throw new Error(
        'The Places API returned an unreadable response. Verify that the Netlify Places function is available.'
      );
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('The Places ')) throw error;
    throw new Error('The Places API response could not be read. Please try again.');
  }

  if (!response.ok) {
    throw new Error(data.error || 'Places near you could not be loaded.');
  }

  return data;
};

const getNearbyPlaces = async (coordinates, radiusMiles, signal) => {
  const data = await requestPlaces(
    'nearby',
    { ...coordinates, radiusMiles },
    signal
  );
  if (!Array.isArray(data)) {
    throw new Error('OpenTripMap returned incomplete place results.');
  }
  return data.filter((place) => place?.xid);
};

const getGasStations = async (coordinates, radiusMiles, signal) => {
  const data = await requestPlaces(
    'gasStations',
    { ...coordinates, radiusMiles },
    signal
  );
  if (!Array.isArray(data)) throw new Error('Fuel station results were incomplete.');
  return data;
};

const getGroceryStores = async (coordinates, radiusMiles, query, signal) => {
  const data = await requestPlaces(
    'groceryStores',
    { ...coordinates, radiusMiles, query },
    signal
  );
  if (!Array.isArray(data)) throw new Error('Grocery store results were incomplete.');
  return data;
};

const getMovies = async (coordinates, radiusMiles, language, date, signal) => {
  const data = await requestPlaces(
    'movies',
    { ...coordinates, radiusMiles, language, date },
    signal
  );
  if (!data || !Array.isArray(data.results)) {
    throw new Error('Movie showtime results were incomplete.');
  }
  return data.results;
};

const getMovieTheaters = async (coordinates, radiusMiles, signal) => {
  const data = await requestPlaces('movieTheaters', { ...coordinates, radiusMiles }, signal);
  if (!Array.isArray(data)) throw new Error('Nearby theater results were incomplete.');
  return data;
};

const geocodeAddress = async (query, signal) => {
  const data = await requestPlaces('geocode', { query }, signal);
  if (!Array.isArray(data) || !data.length) throw new Error('No matching address was found.');
  return data;
};

const formatDistance = (distance) => {
  if (!Number.isFinite(distance)) return '';
  return distance < 1000
    ? `${Math.round(distance)} m away`
    : `${(distance / METERS_PER_MILE).toFixed(1)} mi away`;
};

const formatRadius = (miles) => `${miles} ${miles === 1 ? 'mile' : 'miles'}`;

const formatKind = (kind) =>
  kind
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const getKinds = (place) =>
  typeof place.kinds === 'string'
    ? place.kinds.split(',').map((kind) => kind.trim()).filter(Boolean)
    : [];

const getSecureImageUrl = (value) => {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch (error) {
    return '';
  }
};

const getWikimediaFileName = (value) => {
  if (typeof value !== 'string') return '';
  const match = value
    .trim()
    .match(/^(?:https?:\/\/commons\.wikimedia\.org\/wiki\/)?File:(.+)$/i);
  const fileName = match?.[1]?.split(/[?#]/)[0].replace(/_/g, ' ').trim();
  return fileName && !fileName.toLowerCase().startsWith('category:')
    ? fileName
    : '';
};

const getWikimediaImageUrl = (value) => {
  const fileName = getWikimediaFileName(value);
  return fileName
    ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(
        fileName
      )}?width=640`
    : '';
};

const getWikimediaPageUrl = (value) => {
  const fileName = getWikimediaFileName(value);
  return fileName
    ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fileName)}`
    : '';
};

const getOpenStreetMapImageUrl = (place) =>
  getWikimediaImageUrl(place?.image) ||
  getSecureImageUrl(place?.image) ||
  getWikimediaImageUrl(place?.wikimediaCommons);

const getOpenStreetMapElementUrl = (place) =>
  ['node', 'way', 'relation'].includes(place?.type) &&
  Number.isInteger(place?.id)
    ? `https://www.openstreetmap.org/${place.type}/${place.id}`
    : '';

const formatFuelPrice = (value) => {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value).trim();
  return text.match(/^[$€£]/) ? text : text.match(/^\d+(?:\.\d+)?$/) ? `$${text}` : text;
};

const GasStationCard = ({ station }) => {
  const mapUrl = station.googleMapsUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${station.latitude},${station.longitude}`
    )}`;
  const imageUrl = getSecureImageUrl(station.imageUrl);
  const prices = Object.entries(station.prices || {}).filter(([, value]) => value);
  return (
    <article className="place-card gas-station-card">
      <div className="place-card-content">
        <div className="place-card-topline">
          <span className="place-rating">Fuel station</span>
          {formatDistance(station.distanceMeters) ? (
            <span className="place-distance">{formatDistance(station.distanceMeters)}</span>
          ) : null}
        </div>
        <div className="place-card-summary">
          {imageUrl ? (
            <img className="gas-station-image" src={imageUrl} alt="" loading="lazy" />
          ) : <div className="gas-station-icon" aria-hidden="true">⛽</div>}
          <div className="place-card-main">
            <h3>{station.name}</h3>
            {station.address ? <p className="gas-station-address">{station.address}</p> : null}
            {station.brand && station.brand !== station.name ? (
              <p className="gas-station-address">{station.brand}</p>
            ) : null}
          </div>
        </div>
        <div className="gas-prices" aria-label="Available fuel prices">
          <strong>Available prices</strong>
          {prices.length ? (
            <ul>
              {prices.map(([grade, value]) => (
                <li key={grade}><span>{grade}</span><b>{formatFuelPrice(value)}</b></li>
              ))}
            </ul>
          ) : <p>Price not listed by Google Maps</p>}
          {station.priceUpdated ? <small>Updated {station.priceUpdated}</small> : null}
        </div>
        <div className="place-card-actions">
          <a className="place-map-link" href={mapUrl} target="_blank" rel="noopener noreferrer">
            View on Google Maps <span aria-hidden="true">↗</span>
          </a>
          <a className="place-details-toggle" href={mapUrl} target="_blank" rel="noopener noreferrer">Station details</a>
        </div>
      </div>
    </article>
  );
};

const GroceryStoreCard = ({ store }) => {
  const mapUrl = store.googleMapsUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${store.latitude},${store.longitude}`)}`;
  return (
    <article className="place-card grocery-store-card">
      <div className="place-card-content">
        <div className="place-card-topline">
          <span className="place-rating">{store.category}</span>
          {formatDistance(store.distanceMeters) ? <span className="place-distance">{formatDistance(store.distanceMeters)}</span> : null}
        </div>
        <div className="place-card-summary">
          {store.imageUrl ? <img className="gas-station-image" src={store.imageUrl} alt="" loading="lazy" /> : <div className="gas-station-icon" aria-hidden="true">🛒</div>}
          <div className="place-card-main">
            <h3>{store.name}</h3>
            {store.address ? <p className="gas-station-address">{store.address}</p> : null}
            {store.rating ? <p className="gas-station-address">★ {store.rating}{store.reviewCount ? ` · ${store.reviewCount} reviews` : ''}</p> : null}
          </div>
        </div>
        <div className="place-card-actions">
          <a className="place-map-link" href={mapUrl} target="_blank" rel="noopener noreferrer">View on Google Maps <span aria-hidden="true">↗</span></a>
          {store.phone ? <a className="place-details-toggle" href={`tel:${store.phone}`}>Call store</a> : null}
        </div>
      </div>
    </article>
  );
};

const MovieShowtimeCard = ({ showing }) => (
  <article className="place-card movie-showtime-card">
    <div className="place-card-content">
      <div className="movie-showtime-heading">
        <span className="movie-showtime-label">Movie title</span>
        <h3>{showing.title}</h3>
      </div>
      <dl className="movie-showtime-details">
        <div className="movie-showtime-detail">
          <dt>Language</dt>
          <dd>{showing.language === 'all' ? 'All languages' : showing.language}</dd>
        </div>
        <div className="movie-showtime-detail">
          <dt>Release/showing date</dt>
          <dd>{showing.releaseDate || showing.dateLabel || 'Date unavailable'}</dd>
        </div>
        <div className="movie-showtime-detail">
          <dt>Theater</dt>
          <dd>{showing.theater || 'Theater listed by Google'}</dd>
        </div>
        <div className="movie-showtime-detail">
          <dt>Address</dt>
          <dd>{showing.address || 'Address unavailable'}</dd>
        </div>
      </dl>
      <div className="movie-showtime-meta">
        <span><strong>Screening format:</strong> {showing.format || 'Standard'}</span>
      </div>
      <div className="movie-showtime-times" aria-label={`${showing.title} available showtimes`}>
        <strong>Available showtimes</strong>
        {showing.times.length
          ? showing.times.map((time) => <span key={time}>{time}</span>)
          : <span>Times unavailable</span>}
      </div>
      <div className="place-card-actions">
        {showing.bookingUrl ? (
          <a className="place-map-link" href={showing.bookingUrl} target="_blank" rel="noopener noreferrer">
            Book / select tickets <span aria-hidden="true">↗</span>
          </a>
        ) : null}
        {showing.theaterLink && showing.theaterLink !== showing.bookingUrl ? (
          <a className="place-details-toggle" href={showing.theaterLink} target="_blank" rel="noopener noreferrer">
            Theater details
          </a>
        ) : null}
      </div>
    </div>
  </article>
);

const MovieTheaterCard = ({ theater }) => (
  <article className="place-card movie-theater-card">
    <div className="place-card-content">
      <div className="movie-showtime-heading">
        <span className="movie-showtime-label">Nearby theater</span>
        <h3>{theater.name}</h3>
      </div>
      <dl className="movie-showtime-details">
        <div className="movie-showtime-detail">
          <dt>Distance</dt>
          <dd>{formatDistance(theater.distanceMeters)}</dd>
        </div>
        <div className="movie-showtime-detail">
          <dt>Address</dt>
          <dd>{theater.address || 'Address unavailable'}</dd>
        </div>
      </dl>
      <div className="place-card-actions">
        <a className="place-map-link" href={theater.mapUrl} target="_blank" rel="noopener noreferrer">
          View theater <span aria-hidden="true">↗</span>
        </a>
        <a className="place-details-toggle" href={theater.directionsUrl} target="_blank" rel="noopener noreferrer">
          Directions <span aria-hidden="true">↗</span>
        </a>
        {theater.website ? (
          <a className="place-details-toggle" href={theater.website} target="_blank" rel="noopener noreferrer">
            {theater.websiteIsSearch ? 'Find theater website' : 'Official theater website'}
          </a>
        ) : null}
        {theater.phone ? (
          <a className="place-details-toggle" href={`tel:${theater.phone}`}>
            Call theater
          </a>
        ) : null}
      </div>
    </div>
  </article>
);

const Places = () => {
  const [status, setStatus] = useState('locating');
  const [coordinates, setCoordinates] = useState(null);
  const [places, setPlaces] = useState([]);
  const [gasStations, setGasStations] = useState([]);
  const [gasStationsCoordinates, setGasStationsCoordinates] = useState(null);
  const [gasStationsLoading, setGasStationsLoading] = useState(false);
  const [gasStationsError, setGasStationsError] = useState('');
  const [groceryStores, setGroceryStores] = useState([]);
  const [groceryStoresCoordinates, setGroceryStoresCoordinates] = useState(null);
  const [groceryStoresLoading, setGroceryStoresLoading] = useState(false);
  const [groceryStoresError, setGroceryStoresError] = useState('');
  const [grocerySubcategory, setGrocerySubcategory] = useState(GROCERY_SUBCATEGORIES[0]);
  const [movieShowtimes, setMovieShowtimes] = useState([]);
  const [movieShowtimesCoordinates, setMovieShowtimesCoordinates] = useState(null);
  const [movieShowtimesLoading, setMovieShowtimesLoading] = useState(false);
  const [movieShowtimesError, setMovieShowtimesError] = useState('');
  const [movieLanguage, setMovieLanguage] = useState(MOVIE_LANGUAGES[0]);
  const [movieDate, setMovieDate] = useState(getTomorrowDate);
  const [movieTheaters, setMovieTheaters] = useState([]);
  const [movieTheatersLoading, setMovieTheatersLoading] = useState(false);
  const [movieTheatersError, setMovieTheatersError] = useState('');
  const [addressQuery, setAddressQuery] = useState('');
  const [addressLoading, setAddressLoading] = useState(false);
  const [addressError, setAddressError] = useState('');
  const [category, setCategory] = useState('all');
  const [errorMessage, setErrorMessage] = useState('');
  const [radiusMiles, setRadiusMiles] = useState(DEFAULT_RADIUS_MILES);
  const radiusMilesRef = useRef(DEFAULT_RADIUS_MILES);
  const [canEnterCoordinates, setCanEnterCoordinates] = useState(false);
  const [manualLatitude, setManualLatitude] = useState('');
  const [manualLongitude, setManualLongitude] = useState('');
  const [manualCoordinatesError, setManualCoordinatesError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [expandedPlaceId, setExpandedPlaceId] = useState(null);
  const [detailsById, setDetailsById] = useState({});
  const [detailsErrorById, setDetailsErrorById] = useState({});
  const [osmDetailsById, setOsmDetailsById] = useState({});
  const [osmErrorById, setOsmErrorById] = useState({});
  const [loadingDetailsId, setLoadingDetailsId] = useState(null);
  const detailsRequestsRef = useRef({});
  const osmRequestsRef = useRef({});

  useEffect(() => {
    let isActive = true;
    const controller = new AbortController();

    setStatus('locating');
    setCoordinates(null);
    setPlaces([]);
    setGasStations([]);
    setGasStationsCoordinates(null);
    setGasStationsError('');
    setGroceryStores([]);
    setGroceryStoresCoordinates(null);
    setGroceryStoresError('');
    setGrocerySubcategory(GROCERY_SUBCATEGORIES[0]);
    setMovieShowtimes([]);
    setMovieShowtimesCoordinates(null);
    setMovieShowtimesError('');
    setMovieLanguage(MOVIE_LANGUAGES[0]);
    setMovieTheaters([]);
    setMovieTheatersError('');
    setCategory('all');
    setErrorMessage('');
    setCanEnterCoordinates(false);
    setManualCoordinatesError('');
    setExpandedPlaceId(null);
    setDetailsById({});
    setDetailsErrorById({});
    setOsmDetailsById({});
    setOsmErrorById({});

    getBrowserLocation(LOCATION_OPTIONS)
      .then((currentCoordinates) => {
        if (!isActive) return;

        setCoordinates(currentCoordinates);
        setStatus('loading');

        getNearbyPlaces(
          currentCoordinates,
          radiusMilesRef.current,
          controller.signal
        )
          .then((nearbyPlaces) => {
            if (!isActive) return;
            setPlaces(nearbyPlaces);
            setStatus('ready');
          })
          .catch((error) => {
            if (error.name === 'AbortError' || !isActive) return;
            setErrorMessage(error.message);
            setStatus('error');
          });
      })
      .catch((error) => {
        if (!isActive) return;
        if (error.message === 'Browser location is unavailable.') {
          setErrorMessage(
            'Location is not available in this browser. Enter latitude and longitude below.'
          );
          setCanEnterCoordinates(true);
          setStatus('error');
          return;
        }
        setErrorMessage(getLocationError(error));
        setCanEnterCoordinates(true);
        setStatus('error');
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [refreshKey]);

  const handleRadiusChange = async (event) => {
    const nextRadiusMiles = Number(event.target.value);
    radiusMilesRef.current = nextRadiusMiles;
    setRadiusMiles(nextRadiusMiles);
    setCategory('all');
    setGasStations([]);
    setGasStationsCoordinates(null);
    setGasStationsError('');

    if (!coordinates) return;

    setErrorMessage('');
    setPlaces([]);
    setCanEnterCoordinates(false);
    setStatus('loading');
    try {
      const nearbyPlaces = await getNearbyPlaces(
        coordinates,
        nextRadiusMiles
      );
      setPlaces(nearbyPlaces);
      setStatus('ready');
    } catch (error) {
      setErrorMessage(error.message);
      setStatus('error');
    }
  };

  const handleCategoryChange = async (nextCategory) => {
    setCategory(nextCategory);
    if (nextCategory === 'groceries') {
      await handleGrocerySubcategoryChange(grocerySubcategory);
      return;
    }
    if (nextCategory === 'movies') {
      await handleMovieLanguageChange(movieLanguage, movieDate);
      return;
    }
    if (nextCategory !== 'gas-stations' || !coordinates) return;
    const isCurrent = gasStationsCoordinates &&
      gasStationsCoordinates.latitude === coordinates.latitude &&
      gasStationsCoordinates.longitude === coordinates.longitude &&
      gasStationsCoordinates.radiusMiles === radiusMiles;
    if (isCurrent || gasStationsLoading) return;
    setGasStationsLoading(true);
    setGasStationsError('');
    try {
      const stations = await getGasStations(coordinates, radiusMiles);
      setGasStations(stations);
      setGasStationsCoordinates({ ...coordinates, radiusMiles });
    } catch (error) {
      setGasStationsError(error.message);
    } finally {
      setGasStationsLoading(false);
    }
  };

  const handleMovieLanguageChange = async (nextLanguage, nextDate = movieDate) => {
    setMovieLanguage(nextLanguage);
    if (!coordinates) return;
    const isCurrent = movieShowtimesCoordinates &&
      movieShowtimesCoordinates.latitude === coordinates.latitude &&
      movieShowtimesCoordinates.longitude === coordinates.longitude &&
      movieShowtimesCoordinates.radiusMiles === radiusMiles &&
      movieShowtimesCoordinates.language === nextLanguage &&
      movieShowtimesCoordinates.date === nextDate;
    if (isCurrent || movieShowtimesLoading) return;
    setMovieShowtimesLoading(true);
    setMovieTheatersLoading(true);
    setMovieShowtimesError('');
    setMovieTheatersError('');
    try {
      const [movieResult, theaterResult] = await Promise.allSettled([
        getMovies(coordinates, radiusMiles, nextLanguage, nextDate),
        getMovieTheaters(coordinates, radiusMiles),
      ]);
      if (movieResult.status === 'fulfilled') setMovieShowtimes(movieResult.value);
      else setMovieShowtimesError(movieResult.reason.message);
      if (theaterResult.status === 'fulfilled') setMovieTheaters(theaterResult.value);
      else setMovieTheatersError(theaterResult.reason.message);
      setMovieShowtimesCoordinates({ ...coordinates, radiusMiles, language: nextLanguage, date: nextDate });
    } finally {
      setMovieShowtimesLoading(false);
      setMovieTheatersLoading(false);
    }
  };

  const handleMovieDateChange = async (event) => {
    const nextDate = event.target.value;
    setMovieDate(nextDate);
    if (category === 'movies') {
      await handleMovieLanguageChange(movieLanguage, nextDate);
    }
  };

  const handleAddressSearch = async (event) => {
    event.preventDefault();
    if (!addressQuery.trim()) return;
    setAddressLoading(true);
    setAddressError('');
    try {
      const matches = await geocodeAddress(addressQuery.trim());
      const selected = matches[0];
      const nextCoordinates = {
        latitude: selected.latitude,
        longitude: selected.longitude,
      };
      const nearbyPlaces = await getNearbyPlaces(nextCoordinates, radiusMiles);
      setCoordinates(nextCoordinates);
      setPlaces(nearbyPlaces);
      setMovieShowtimes([]);
      setMovieTheaters([]);
      setMovieShowtimesCoordinates(null);
      setCategory('all');
      setStatus('ready');
    } catch (error) {
      setAddressError(error.message);
    } finally {
      setAddressLoading(false);
    }
  };

  const handleGrocerySubcategoryChange = async (nextSubcategory) => {
    setGrocerySubcategory(nextSubcategory);
    if (!coordinates) return;
    const isCurrent = groceryStoresCoordinates &&
      groceryStoresCoordinates.latitude === coordinates.latitude &&
      groceryStoresCoordinates.longitude === coordinates.longitude &&
      groceryStoresCoordinates.radiusMiles === radiusMiles &&
      groceryStoresCoordinates.query === nextSubcategory;
    if (isCurrent || groceryStoresLoading) return;
    setGroceryStoresLoading(true);
    setGroceryStoresError('');
    try {
      const stores = await getGroceryStores(coordinates, radiusMiles, nextSubcategory);
      setGroceryStores(stores);
      setGroceryStoresCoordinates({ ...coordinates, radiusMiles, query: nextSubcategory });
    } catch (error) {
      setGroceryStoresError(error.message);
    } finally {
      setGroceryStoresLoading(false);
    }
  };

  const searchManualCoordinates = async (event) => {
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
      setManualCoordinatesError(
        'Enter a latitude from -90 to 90 and a longitude from -180 to 180.'
      );
      return;
    }

    const currentCoordinates = { latitude, longitude };
    setManualCoordinatesError('');
    setCanEnterCoordinates(false);
    setCoordinates(currentCoordinates);
    setPlaces([]);
    setCategory('all');
    setMovieShowtimes([]);
    setMovieShowtimesCoordinates(null);
    setMovieShowtimesError('');
    setStatus('loading');

    try {
      const nearbyPlaces = await getNearbyPlaces(
        currentCoordinates,
        radiusMiles
      );
      setPlaces(nearbyPlaces);
      setStatus('ready');
    } catch (error) {
      setErrorMessage(error.message);
      setStatus('error');
    }
  };

  const loadPlaceDetails = useCallback((place) => {
    if (detailsRequestsRef.current[place.xid]) {
      return detailsRequestsRef.current[place.xid];
    }

    const request = requestPlaces('details', { xid: place.xid })
      .then((details) => {
        setDetailsById((current) => ({ ...current, [place.xid]: details }));
        return details;
      })
      .finally(() => {
        delete detailsRequestsRef.current[place.xid];
      });
    detailsRequestsRef.current[place.xid] = request;
    return request;
  }, []);

  const loadOpenStreetMapDetails = useCallback((place) => {
    if (osmRequestsRef.current[place.xid]) {
      return osmRequestsRef.current[place.xid];
    }

    if (
      !place.point ||
      !Number.isFinite(place.point.lat) ||
      !Number.isFinite(place.point.lon) ||
      !place.name
    ) {
      return Promise.reject(
        new Error('OpenStreetMap details are unavailable for this place.')
      );
    }

    const request = requestPlaces('osmDetails', {
      name: place.name,
      latitude: place.point.lat,
      longitude: place.point.lon,
    })
      .then((result) => {
      if (
        !result ||
        typeof result !== 'object' ||
        !Object.prototype.hasOwnProperty.call(result, 'place')
      ) {
          throw new Error('OpenStreetMap returned incomplete place details.');
        }
        setOsmDetailsById((current) => ({
          ...current,
          [place.xid]: result.place,
        }));
        return result.place;
      })
      .finally(() => {
        delete osmRequestsRef.current[place.xid];
      });
    osmRequestsRef.current[place.xid] = request;
    return request;
  }, []);

  const openPlaceDetails = async (place) => {
    if (expandedPlaceId === place.xid) {
      setExpandedPlaceId(null);
      return;
    }

    setExpandedPlaceId(place.xid);
    setDetailsErrorById((current) => ({ ...current, [place.xid]: '' }));
    const hasOsmDetails = Object.prototype.hasOwnProperty.call(
      osmDetailsById,
      place.xid
    );
    if (detailsById[place.xid] && hasOsmDetails) return;

    setLoadingDetailsId(place.xid);
    setOsmErrorById((current) => ({ ...current, [place.xid]: '' }));
    const requests = [];
    if (!detailsById[place.xid]) {
      requests.push(
        loadPlaceDetails(place).catch((error) => {
          setDetailsErrorById((current) => ({
            ...current,
            [place.xid]: error.message,
          }));
        })
      );
    }
    if (!hasOsmDetails) {
      requests.push(
        loadOpenStreetMapDetails(place).catch((error) => {
          setOsmErrorById((current) => ({
            ...current,
            [place.xid]: error.message,
          }));
        })
      );
    }

    try {
      await Promise.all(requests);
    } finally {
      setLoadingDetailsId(null);
    }
  };

  const activeCategory = CATEGORIES.find((item) => item.id === category);
  const filteredPlaces =
    category === 'gas-stations'
      ? []
      : category === 'all'
      ? places
      : places.filter((place) => {
          const kinds = getKinds(place).join(',').toLowerCase();
          return activeCategory.terms.some((term) => kinds.includes(term));
        });
  const filteredGasStations = category === 'gas-stations' ? gasStations : [];
  const filteredGroceryStores = category === 'groceries' ? groceryStores : [];
  const filteredMovieShowtimes = category === 'movies' ? movieShowtimes : [];
  const filteredMovieTheaters = category === 'movies' ? movieTheaters : [];
  const resultCount = category === 'gas-stations'
    ? filteredGasStations.length
    : category === 'groceries'
      ? filteredGroceryStores.length
      : category === 'movies'
        ? (filteredMovieShowtimes.length || filteredMovieTheaters.length)
        : filteredPlaces.length;

  return (
    <section className="places-page" aria-labelledby="places-title">
      <header className="places-heading">
        <div>
          <p className="places-eyebrow">EXPLORE NEAR YOU</p>
          <h1 id="places-title">Find your next favorite place.</h1>
          <p className="places-subtitle">
            Discover theaters, movies, parks, attractions, museums, monuments,
            nature, viewpoints, and more around your current location.
          </p>
        </div>
        <div className="places-heading-actions">
          <label className="places-radius-control" htmlFor="places-radius">
            Search radius
            <select
              id="places-radius"
              value={radiusMiles}
              onChange={handleRadiusChange}
              disabled={status === 'locating' || status === 'loading'}
            >
              {RADIUS_OPTIONS_MILES.map((miles) => (
                <option value={miles} key={miles}>
                  {formatRadius(miles)}
                </option>
              ))}
            </select>
          </label>
          <button
            className="places-refresh"
            type="button"
            onClick={() => setRefreshKey((current) => current + 1)}
            disabled={status === 'locating' || status === 'loading'}
          >
            <span aria-hidden="true">↻</span>
            Refresh places
          </button>
        </div>
      </header>

      <form className="places-address-search" onSubmit={handleAddressSearch}>
        <label htmlFor="places-address-query">Search theaters around an address</label>
        <div className="places-address-search-row">
          <input
            id="places-address-query"
            type="search"
            value={addressQuery}
            onChange={(event) => setAddressQuery(event.target.value)}
            placeholder="City, address, or landmark"
            aria-describedby="places-address-help"
          />
          <button type="submit" disabled={addressLoading || !addressQuery.trim()}>
            {addressLoading ? 'Searching…' : 'Search address'}
          </button>
        </div>
        <p id="places-address-help">Or use your current location above. The selected radius applies to either search center.</p>
        {addressError ? <p className="places-address-error" role="alert">{addressError}</p> : null}
      </form>

      <p className="places-privacy-note">
        Your browser may ask to use your location the first time. We reuse saved
        coordinates for weather and places near you. If location is unavailable,
        you can enter coordinates manually. Coordinates are sent to OpenTripMap
        or SerpApi to find results within {formatRadius(radiusMiles)}. When you open a
        place’s details, its name and approximate coordinates are also sent to
        OpenStreetMap to look up opening hours and photo references.
      </p>

      {status === 'locating' || status === 'loading' ? (
        <div className="places-message" role="status" aria-live="polite">
          <span className="places-spinner" aria-hidden="true" />
          <p>
            {status === 'locating'
              ? 'Getting your location…'
              : 'Finding places near you…'}
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="places-error" role="alert">
          <span className="places-error-icon" aria-hidden="true">
            !
          </span>
          <div>
            <h2>We couldn’t find places near you yet</h2>
            <p>{errorMessage}</p>
            <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>
              Try again
            </button>
            {canEnterCoordinates ? (
              <form
                className="places-manual-form"
                aria-label="Search places by coordinates"
                onSubmit={searchManualCoordinates}
              >
                <h3>Search with coordinates</h3>
                <div className="places-manual-fields">
                  <label>
                    Latitude
                    <input
                      type="number"
                      inputMode="decimal"
                      min="-90"
                      max="90"
                      step="any"
                      required
                      value={manualLatitude}
                      onChange={(event) => setManualLatitude(event.target.value)}
                    />
                  </label>
                  <label>
                    Longitude
                    <input
                      type="number"
                      inputMode="decimal"
                      min="-180"
                      max="180"
                      step="any"
                      required
                      value={manualLongitude}
                      onChange={(event) => setManualLongitude(event.target.value)}
                    />
                  </label>
                </div>
                {manualCoordinatesError ? (
                  <p className="places-manual-error" role="status">
                    {manualCoordinatesError}
                  </p>
                ) : null}
                <button type="submit">Search coordinates</button>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}

      {status === 'ready' ? (
        <section className="places-results" aria-labelledby="places-results-title">
          <div className="places-results-heading">
            <div>
              <p className="places-eyebrow">AROUND YOUR LOCATION</p>
              <h2 id="places-results-title">Popular places near you</h2>
              {coordinates ? (
                <p className="places-coordinates">
                  {coordinates.latitude.toFixed(3)}°,{' '}
                  {coordinates.longitude.toFixed(3)}° · Within{' '}
                  {formatRadius(radiusMiles)}
                </p>
              ) : null}
            </div>
            <span className="places-result-count">
              {resultCount}{' '}
              {resultCount === 1 ? 'place' : 'places'}
            </span>
          </div>

          <div
            className="places-categories"
            role="group"
            aria-label="Filter places by category"
          >
            {CATEGORIES.map((item) => (
              <button
                className={`places-category ${
                  category === item.id ? 'places-category--active' : ''
                }`}
                type="button"
                key={item.id}
                aria-pressed={category === item.id}
                onClick={() => handleCategoryChange(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {category === 'groceries' ? (
            <div className="places-categories places-subcategories" role="group" aria-label="Filter grocery stores by subcategory">
              {GROCERY_SUBCATEGORIES.map((item) => (
                <button className={`places-category ${grocerySubcategory === item ? 'places-category--active' : ''}`} type="button" key={item} aria-pressed={grocerySubcategory === item} onClick={() => handleGrocerySubcategoryChange(item)}>{item}</button>
              ))}
            </div>
          ) : null}

          {category === 'movies' ? (
            <div className="places-movie-controls">
              <label className="places-movie-date" htmlFor="places-movie-date">
                Future date
                <input
                  id="places-movie-date"
                  type="date"
                  min={getTomorrowDate()}
                  value={movieDate}
                  onChange={handleMovieDateChange}
                />
              </label>
              <div className="places-categories places-subcategories" role="group" aria-label="Filter movies by language">
                {MOVIE_LANGUAGES.map((item) => (
                  <button className={`places-category ${movieLanguage === item ? 'places-category--active' : ''}`} type="button" key={item} aria-pressed={movieLanguage === item} onClick={() => handleMovieLanguageChange(item, movieDate)}>
                    {item === 'all' ? 'All languages' : item}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {category === 'gas-stations' && gasStationsLoading ? (
            <div className="places-message" role="status"><span className="places-spinner" aria-hidden="true" /><p>Finding gas stations near you…</p></div>
          ) : gasStationsError && category === 'gas-stations' ? (
            <div className="places-empty-state"><h3>Gas stations could not be loaded</h3><p>{gasStationsError}</p></div>
          ) : category === 'gas-stations' && filteredGasStations.length ? (
            <div className="places-grid">
              {filteredGasStations.map((station) => <GasStationCard key={station.xid} station={station} />)}
            </div>
          ) : category === 'groceries' && groceryStoresLoading ? (
            <div className="places-message" role="status"><span className="places-spinner" aria-hidden="true" /><p>Finding {grocerySubcategory.toLowerCase()} near you…</p></div>
          ) : category === 'groceries' && groceryStoresError ? (
            <div className="places-empty-state"><h3>Grocery stores could not be loaded</h3><p>{groceryStoresError}</p></div>
          ) : category === 'groceries' && filteredGroceryStores.length ? (
            <div className="places-grid">
              {filteredGroceryStores.map((store) => <GroceryStoreCard key={store.xid} store={store} />)}
            </div>
          ) : category === 'movies' && (movieShowtimesLoading || movieTheatersLoading) ? (
            <div className="places-message" role="status"><span className="places-spinner" aria-hidden="true" /><p>Finding movie release dates and showtimes near you…</p></div>
          ) : category === 'movies' && filteredMovieShowtimes.length ? (
            <div className="places-grid">
              {filteredMovieShowtimes.map((showing) => <MovieShowtimeCard key={showing.id} showing={showing} />)}
            </div>
          ) : category === 'movies' && movieTheaters.length ? (
            <>
              <div className="places-results-heading movie-theaters-heading">
                <div>
                  <p className="places-eyebrow">RADIUS SEARCH</p>
                  <h2>Nearby movie theaters</h2>
                  <p className="places-subtitle">No future showtimes were published yet, but these theaters are within your selected radius.</p>
                </div>
              </div>
              <div className="places-grid">
                {movieTheaters.map((theater) => <MovieTheaterCard key={theater.id} theater={theater} />)}
              </div>
            </>
          ) : category === 'movies' && (movieShowtimesError || movieTheatersError) ? (
            <div className="places-empty-state"><h3>Movie theaters or showtimes could not be loaded</h3><p>{movieShowtimesError || movieTheatersError}</p></div>
          ) : filteredPlaces.length ? (
            <div className="places-grid">
              {filteredPlaces.map((place) => {
                const isExpanded = expandedPlaceId === place.xid;
                const details = detailsById[place.xid];
                const osmDetails = osmDetailsById[place.xid];
                const hasOsmDetails = Object.prototype.hasOwnProperty.call(
                  osmDetailsById,
                  place.xid
                );
                const photoUrl =
                  getSecureImageUrl(details?.preview?.source) ||
                  getSecureImageUrl(details?.image) ||
                  getOpenStreetMapImageUrl(osmDetails);
                const wikimediaReference = [
                  osmDetails?.wikimediaCommons,
                  osmDetails?.image,
                ].find((reference) => getWikimediaFileName(reference));
                const wikimediaImageUrl =
                  getWikimediaImageUrl(wikimediaReference);
                const wikimediaPageUrl =
                  getWikimediaPageUrl(wikimediaReference);
                const osmRecordUrl = getOpenStreetMapElementUrl(osmDetails);
                const isWikimediaPhoto =
                  Boolean(wikimediaImageUrl) && photoUrl === wikimediaImageUrl;
                const kinds = getKinds(place)
                  .filter((kind) => kind !== 'interesting_places')
                  .slice(0, 3);
                const rate = Number.parseInt(place.rate, 10);
                const mapUrl = place.point
                  ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(
                      place.point.lat
                    )}&mlon=${encodeURIComponent(
                      place.point.lon
                    )}#map=16/${encodeURIComponent(
                      place.point.lat
                    )}/${encodeURIComponent(place.point.lon)}`
                  : '';

                return (
                  <article className="place-card" key={place.xid}>
                    <div className="place-card-content">
                      <div className="place-card-topline">
                        <span className="place-rating">
                          {Number.isFinite(rate)
                            ? `Popularity ${rate}/3${String(place.rate).endsWith('h') ? ' · Heritage' : ''}`
                            : 'Popular place'}
                        </span>
                        {formatDistance(place.dist) ? (
                          <span className="place-distance">
                            {formatDistance(place.dist)}
                          </span>
                        ) : null}
                      </div>
                      <div className="place-card-summary">
                        <PlaceThumbnail
                          place={place}
                          details={details}
                          osmDetails={osmDetails}
                          onLoadDetails={loadPlaceDetails}
                        />
                        <div className="place-card-main">
                          <h3>{place.name || 'Nearby place'}</h3>
                          {kinds.length ? (
                            <ul
                              className="place-kinds"
                              aria-label="Place categories"
                            >
                              {kinds.map((kind) => (
                                <li key={kind}>{formatKind(kind)}</li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      </div>
                      <div className="place-card-actions">
                        {mapUrl ? (
                          <a
                            className="place-map-link"
                            href={mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            View on OpenStreetMap <span aria-hidden="true">↗</span>
                          </a>
                        ) : null}
                        <button
                          className="place-details-toggle"
                          type="button"
                          aria-expanded={isExpanded}
                          aria-controls={`place-details-${place.xid}`}
                          onClick={() => openPlaceDetails(place)}
                          disabled={
                            loadingDetailsId !== null &&
                            loadingDetailsId !== place.xid
                          }
                        >
                          {isExpanded ? 'Hide details' : 'Details & description'}
                        </button>
                      </div>
                    </div>

                    {isExpanded ? (
                      <div
                        className="place-details"
                        id={`place-details-${place.xid}`}
                      >
                        {loadingDetailsId === place.xid ? (
                          <p className="place-details-status" role="status">
                            Loading place details…
                          </p>
                        ) : null}
                        {detailsErrorById[place.xid] ? (
                          <p className="place-details-error" role="alert">
                            {detailsErrorById[place.xid]}
                          </p>
                        ) : null}
                        {osmErrorById[place.xid] ? (
                          <p className="place-details-error" role="status">
                            {osmErrorById[place.xid]}
                          </p>
                        ) : null}
                        {details ? (
                          <>
                            {photoUrl ? (
                              <img
                                className="place-photo"
                                src={photoUrl}
                                alt={`A view of ${place.name || 'this place'}`}
                                loading="lazy"
                              />
                            ) : null}
                            {isWikimediaPhoto && wikimediaPageUrl ? (
                              <p className="place-photo-credit">
                                Photo: <a
                                  href={wikimediaPageUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Wikimedia Commons
                                </a>
                              </p>
                            ) : null}
                            <p className="place-description">
                              {details.wikipedia_extracts?.text ||
                                details.info?.descr ||
                                'No description is available for this place yet.'}
                            </p>
                            <div className="place-detail-links">
                              {details.wikipedia ? (
                                <a
                                  href={details.wikipedia}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Read on Wikipedia <span aria-hidden="true">↗</span>
                                </a>
                              ) : null}
                              {details.url ? (
                                <a
                                  href={details.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Official website <span aria-hidden="true">↗</span>
                                </a>
                              ) : null}
                              {details.otm ? (
                                <a
                                  href={details.otm}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  OpenTripMap page <span aria-hidden="true">↗</span>
                                </a>
                              ) : null}
                            </div>
                          </>
                        ) : null}
                        {hasOsmDetails ? (
                          osmDetails ? (
                            <section
                              className="place-opening-hours"
                              aria-label="Opening hours from OpenStreetMap"
                            >
                              <h4>Opening hours</h4>
                              <p>
                                {osmDetails.openingHours ||
                                  'Not listed in OpenStreetMap.'}
                              </p>
                              <small>
                                Hours may be incomplete or out of date.
                              </small>
                              {osmRecordUrl ? (
                                <a
                                  href={osmRecordUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  OpenStreetMap record
                                  <span aria-hidden="true"> ↗</span>
                                </a>
                              ) : null}
                            </section>
                          ) : (
                            <p className="place-details-status">
                              No matching OpenStreetMap record was found.
                            </p>
                          )
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="places-empty-state">
              <span aria-hidden="true">⌖</span>
              <h3>
                {category === 'gas-stations'
                  ? 'No gas stations found nearby'
                  : category === 'movies'
                  ? 'No movie release dates or showtimes found nearby'
                  : places.length
                  ? 'No places in this category'
                  : 'No popular places found nearby'}
              </h3>
              <p>
                {category === 'gas-stations'
                  ? 'Try a larger search radius or another area.'
                  : category === 'movies'
                  ? 'Try All languages, a larger search radius, or another area.'
                  : places.length
                  ? 'Try another category to see more places.'
                  : 'Try refreshing your location or exploring another area.'}
              </p>
            </div>
          )}

          <p className="places-attribution">
            Place information provided by{' '}
            <a href="https://opentripmap.com/" target="_blank" rel="noreferrer">
              OpenTripMap
            </a>{' '}
            and data © OpenStreetMap{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
            >
              contributors
            </a>
            {' '}and movie release/showtime information by{' '}
            <a href="https://serpapi.com/showtimes-results" target="_blank" rel="noreferrer">
              SerpApi / Google Showtimes
            </a>
            {' '}and nearby theater/address data by{' '}
            <a href="https://www.latlng.work/free-places-api" target="_blank" rel="noreferrer">
              LatLng Places
            </a>
          </p>
        </section>
      ) : null}
    </section>
  );
};

const PlaceThumbnail = ({ place, details, osmDetails, onLoadDetails }) => {
  const thumbnailRef = useRef(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const imageUrl = [
    place.preview?.source,
    place.image,
    details?.preview?.source,
    details?.image,
    getOpenStreetMapImageUrl(osmDetails),
  ]
    .map(getSecureImageUrl)
    .find(Boolean);

  useEffect(() => {
    if (imageUrl || details || isUnavailable) return undefined;

    const thumbnail = thumbnailRef.current;
    if (!thumbnail) return undefined;

    let isActive = true;
    const loadDetails = () => {
      setIsLoading(true);
      onLoadDetails(place)
        .catch(() => {
          if (isActive) setIsUnavailable(true);
        })
        .finally(() => {
          if (isActive) setIsLoading(false);
        });
    };

    if (typeof window.IntersectionObserver !== 'function') {
      loadDetails();
      return () => {
        isActive = false;
      };
    }

    const observer = new window.IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      loadDetails();
    }, { rootMargin: '120px' });
    observer.observe(thumbnail);

    return () => {
      isActive = false;
      observer.disconnect();
    };
  }, [details, imageUrl, isUnavailable, onLoadDetails, place]);

  return (
    <div className="place-thumbnail" ref={thumbnailRef}>
      {imageUrl && !isUnavailable ? (
        <img
          src={imageUrl}
          alt={`Preview of ${place.name || 'nearby place'}`}
          loading="lazy"
          onError={() => setIsUnavailable(true)}
        />
      ) : (
        <span aria-hidden="true">
          {isLoading
            ? 'Loading photo…'
            : isUnavailable
              ? 'Photo unavailable'
              : 'No photo'}
        </span>
      )}
    </div>
  );
};

export default Places;
