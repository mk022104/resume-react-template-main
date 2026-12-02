import React, { useEffect, useState } from 'react';
import { getBrowserLocation } from '../../common/browserLocation';
import './Rentals.css';

const RADIUS_OPTIONS_MILES = [1, 5, 10, 25, 50, 100];
const PROPERTY_TYPE_OPTIONS = [
  { value: 'Apartment|Condo', label: 'Apartments & condos' },
  { value: 'Apartment', label: 'Apartments' },
  { value: 'Condo', label: 'Condos' },
  { value: 'Townhouse', label: 'Townhouses' },
  { value: 'Single Family', label: 'Single-family homes' },
  { value: 'Multi-Family', label: 'Multi-family homes' },
  { value: 'Manufactured', label: 'Manufactured homes' },
];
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

const requestRentals = async (coordinates, radiusMiles, propertyType, signal) => {
  const response = await fetch('/api/rentals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...coordinates, radiusMiles, propertyType }),
    signal,
  });
  const contentType = response.headers?.get('content-type') || '';
  if (contentType.toLowerCase().includes('text/html')) {
    throw new Error(
      'The Rentals API returned a web page instead of JSON. Locally, run `npm run netlify:dev`; on Vercel, verify the Rentals function is deployed.'
    );
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new Error('The Rentals API returned an unreadable response.');
  }
  if (!response.ok) {
    throw new Error(data.error || 'Rental listings could not be loaded.');
  }
  if (!Array.isArray(data)) {
    throw new Error('RentCast returned incomplete rental listings.');
  }
  return data;
};

const formatRent = (price) =>
  Number.isFinite(price)
    ? `${new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
      }).format(price)} / month`
    : 'Rent not provided';

const formatListedDate = (value) => {
  if (typeof value !== 'string' || !value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : `Listed ${date.toLocaleDateString()}`;
};

const getMapUrl = (listing) => {
  const query =
    listing.formattedAddress ||
    (Number.isFinite(listing.latitude) && Number.isFinite(listing.longitude)
      ? `${listing.latitude},${listing.longitude}`
      : '');
  return query
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        query
      )}`
    : '';
};

const Rentals = () => {
  const [coordinates, setCoordinates] = useState(null);
  const [listings, setListings] = useState([]);
  const [status, setStatus] = useState('locating');
  const [errorMessage, setErrorMessage] = useState('');
  const [radiusMiles, setRadiusMiles] = useState(10);
  const [propertyType, setPropertyType] = useState('Apartment|Condo');
  const [manualLatitude, setManualLatitude] = useState('');
  const [manualLongitude, setManualLongitude] = useState('');
  const [manualCoordinatesError, setManualCoordinatesError] = useState('');
  const [canEnterCoordinates, setCanEnterCoordinates] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [locationRetryKey, setLocationRetryKey] = useState(0);

  useEffect(() => {
    let isActive = true;
    getBrowserLocation(LOCATION_OPTIONS)
      .then((location) => {
        if (isActive) {
          setCoordinates(location);
          setStatus('loading');
          setCanEnterCoordinates(false);
        }
      })
      .catch((error) => {
        if (!isActive) return;
        setErrorMessage(
          error.message === 'Browser location is unavailable.'
            ? 'Location is not available in this browser. Enter latitude and longitude below.'
            : getLocationError(error)
        );
        setCanEnterCoordinates(true);
        setStatus('error');
      });

    return () => {
      isActive = false;
    };
  }, [locationRetryKey]);

  useEffect(() => {
    if (!coordinates) return undefined;

    const controller = new AbortController();
    let isActive = true;
    setStatus('loading');
    setErrorMessage('');
    setListings([]);

    requestRentals(coordinates, radiusMiles, propertyType, controller.signal)
      .then((results) => {
        if (!isActive) return;
        setListings(results);
        setStatus('ready');
      })
      .catch((error) => {
        if (error.name === 'AbortError' || !isActive) return;
        setErrorMessage(error.message);
        setStatus('error');
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [coordinates, radiusMiles, propertyType, refreshKey]);

  const searchManualCoordinates = (event) => {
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

    setManualCoordinatesError('');
    setErrorMessage('');
    setCoordinates({ latitude, longitude });
    setCanEnterCoordinates(false);
  };

  return (
    <section className="rentals-page" aria-labelledby="rentals-title">
      <header className="rentals-heading">
        <div>
          <p className="rentals-eyebrow">RENTALS NEAR YOU</p>
          <h1 id="rentals-title">Find a place to call home.</h1>
          <p className="rentals-subtitle">
            Browse nearby apartments, condos, and other long-term rental
            listings.
          </p>
        </div>
        <div className="rentals-controls">
          <label htmlFor="rentals-property-type">
            Property type
            <select
              id="rentals-property-type"
              value={propertyType}
              onChange={(event) => setPropertyType(event.target.value)}
              disabled={status === 'locating' || status === 'loading'}
            >
              {PROPERTY_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="rentals-radius">
            Search radius
            <select
              id="rentals-radius"
              value={radiusMiles}
              onChange={(event) => setRadiusMiles(Number(event.target.value))}
              disabled={status === 'locating' || status === 'loading'}
            >
              {RADIUS_OPTIONS_MILES.map((miles) => (
                <option key={miles} value={miles}>
                  {miles} {miles === 1 ? 'mile' : 'miles'}
                </option>
              ))}
            </select>
          </label>
          <button
            className="rentals-refresh"
            type="button"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={status === 'locating' || status === 'loading'}
          >
            Refresh listings
          </button>
        </div>
      </header>

      <p className="rentals-privacy-note">
        Your browser location is used to search RentCast for listings within
        {` ${radiusMiles} ${radiusMiles === 1 ? 'mile' : 'miles'}`}. If you
        decline location access, you can enter coordinates manually. Your API
        key is kept on the server.
      </p>

      {status === 'locating' || status === 'loading' ? (
        <div className="rentals-message" role="status" aria-live="polite">
          <span className="rentals-spinner" aria-hidden="true" />
          <p>
            {status === 'locating'
              ? 'Getting your location…'
              : 'Searching for rentals near you…'}
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="rentals-error" role="alert">
          <h2>Rental listings aren’t available yet</h2>
          <p>{errorMessage}</p>
          <button
            type="button"
            onClick={() =>
              canEnterCoordinates
                ? setLocationRetryKey((key) => key + 1)
                : setRefreshKey((key) => key + 1)
            }
          >
            Try again
          </button>
          {canEnterCoordinates ? (
            <form
              className="rentals-manual-form"
              aria-label="Search rentals by coordinates"
              onSubmit={searchManualCoordinates}
            >
              <h3>Search with coordinates</h3>
              <div className="rentals-manual-fields">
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
                <p className="rentals-manual-error" role="status">
                  {manualCoordinatesError}
                </p>
              ) : null}
              <button type="submit">Search coordinates</button>
            </form>
          ) : null}
        </div>
      ) : null}

      {status === 'ready' ? (
        <section className="rentals-results" aria-labelledby="rentals-results-title">
          <div className="rentals-results-heading">
            <div>
              <p className="rentals-eyebrow">AVAILABLE LONG-TERM RENTALS</p>
              <h2 id="rentals-results-title">Listings near you</h2>
              {coordinates ? (
                <p className="rentals-coordinates">
                  {coordinates.latitude.toFixed(3)}°,{' '}
                  {coordinates.longitude.toFixed(3)}° · Within {radiusMiles}{' '}
                  {radiusMiles === 1 ? 'mile' : 'miles'}
                </p>
              ) : null}
            </div>
            <span className="rentals-result-count">
              {listings.length} {listings.length === 1 ? 'listing' : 'listings'}
            </span>
          </div>

          {listings.length ? (
            <div className="rentals-grid">
              {listings.map((listing) => {
                const mapUrl = getMapUrl(listing);
                return (
                  <article className="rental-card" key={listing.id}>
                    <div className="rental-card-content">
                      <div className="rental-card-topline">
                        <span className="rental-type">
                          {listing.propertyType}
                        </span>
                        {listing.status ? (
                          <span className="rental-status">{listing.status}</span>
                        ) : null}
                      </div>
                      <p className="rental-price">{formatRent(listing.price)}</p>
                      <h3>
                        {listing.formattedAddress || 'Address not provided'}
                      </h3>
                      <ul className="rental-details" aria-label="Property details">
                        {listing.bedrooms !== null ? (
                          <li>
                            {listing.bedrooms === 0
                              ? 'Studio'
                              : `${listing.bedrooms} ${
                                  listing.bedrooms === 1 ? 'bedroom' : 'bedrooms'
                                }`}
                          </li>
                        ) : null}
                        {listing.bathrooms !== null ? (
                          <li>
                            {listing.bathrooms}{' '}
                            {listing.bathrooms === 1 ? 'bath' : 'baths'}
                          </li>
                        ) : null}
                        {listing.squareFootage !== null ? (
                          <li>
                            {listing.squareFootage.toLocaleString()} sq ft
                          </li>
                        ) : null}
                      </ul>
                      <div className="rental-card-footer">
                        <div>
                          {formatListedDate(listing.listedDate) ? (
                            <p>{formatListedDate(listing.listedDate)}</p>
                          ) : null}
                          {listing.daysOnMarket !== null ? (
                            <p>
                              {listing.daysOnMarket}{' '}
                              {listing.daysOnMarket === 1 ? 'day' : 'days'} on
                              market
                            </p>
                          ) : null}
                        </div>
                        {mapUrl ? (
                          <a
                            href={mapUrl}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`View ${listing.formattedAddress || 'rental'} on map`}
                          >
                            View map
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rentals-empty-state">
              <span aria-hidden="true">⌂</span>
              <h3>No matching rental listings found</h3>
              <p>Try a wider search radius or a different property type.</p>
            </div>
          )}
          <p className="rentals-attribution">
            Listing data provided by{' '}
            <a
              href="https://www.rentcast.io/"
              target="_blank"
              rel="noreferrer"
            >
              RentCast
            </a>
            .
          </p>
        </section>
      ) : null}
    </section>
  );
};

export default Rentals;
