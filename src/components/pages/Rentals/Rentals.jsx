import React, { useEffect, useState } from 'react';
import { getBrowserLocation } from '../../common/browserLocation';
import './Rentals.css';

const DEFAULT_SOURCE = 'zillow-rentals';
const EARTH_RADIUS_MILES = 3958.7613;
const LOCATION_OPTIONS = {
  enableHighAccuracy: false,
  maximumAge: 300000,
  timeout: 10000,
};
const SOURCE_GROUPS = [
  {
    label: 'United States',
    options: [
      { value: 'zillow-rentals', label: 'Zillow Rentals' },
      { value: 'realtor', label: 'Realtor.com' },
      { value: 'redfin-rentals', label: 'Redfin Rentals' },
      { value: 'zumper', label: 'Zumper' },
      { value: 'apartments-com', label: 'Apartments.com' },
    ],
  },
  {
    label: 'United States & Canada',
    options: [{ value: 'padmapper', label: 'PadMapper' }],
  },
  {
    label: 'United Kingdom',
    options: [
      { value: 'rightmove', label: 'Rightmove' },
      { value: 'zoopla', label: 'Zoopla' },
    ],
  },
  {
    label: 'Europe',
    options: [
      { value: 'idealista', label: 'Idealista (Spain, Italy, Portugal)' },
      { value: 'immobiliare', label: 'Immobiliare.it (Italy)' },
      { value: 'immobilienscout24', label: 'ImmoScout24 (Germany)' },
      { value: 'kleinanzeigen', label: 'Kleinanzeigen (Germany)' },
      { value: 'fotocasa', label: 'Fotocasa (Spain)' },
      { value: 'funda', label: 'Funda (Netherlands)' },
      { value: 'leboncoin', label: 'Leboncoin (France)' },
      { value: 'daft', label: 'Daft.ie (Ireland)' },
      { value: 'otodom', label: 'Otodom (Poland)' },
      { value: 'imovirtual', label: 'Imovirtual (Portugal)' },
    ],
  },
  {
    label: 'United Arab Emirates',
    options: [
      { value: 'bayut', label: 'Bayut' },
      { value: 'propertyfinder', label: 'Property Finder' },
    ],
  },
];

const getLocationError = (error) => {
  if (error.code === 1) {
    return 'Location access is blocked. Allow location access in your browser settings or enter coordinates below.';
  }
  if (error.code === 3) {
    return 'Your location took too long to respond. Enter latitude and longitude below or try again.';
  }
  return 'We could not determine your location. Check your browser settings or enter coordinates below.';
};

const requestRentals = async ({ coordinates, source }) => {
  const response = await fetch('/api/rentals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...coordinates, source }),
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
    const requestError = new Error(
      data.error || 'Rental listings could not be loaded.'
    );
    requestError.buyUrl = data.buyUrl;
    requestError.upgradeUrl = data.upgradeUrl;
    throw requestError;
  }
  if (!Array.isArray(data.listings)) {
    throw new Error('ListingRail returned incomplete rental listings.');
  }
  return data;
};

const formatRent = (price, currency, period) => {
  if (!Number.isFinite(price)) return 'Rent not provided';
  const validCurrency = /^[A-Z]{3}$/.test(currency || '') ? currency : 'USD';
  const amount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: validCurrency,
    maximumFractionDigits: 0,
  }).format(price);
  return period ? `${amount} / ${period}` : amount;
};

const formatListedDate = (value) => {
  if (typeof value !== 'string' || !value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : `Listed ${date.toLocaleDateString()}`;
};

const getCurrencyCode = (currency) =>
  /^[A-Z]{3}$/.test(currency || '') ? currency : 'USD';

const getMonthlyRent = (listing) => {
  if (!Number.isFinite(listing.price) || listing.price < 0) return null;
  const period = String(listing.pricePeriod || '').trim().toLowerCase();
  const monthlyFactors = {
    month: 1,
    monthly: 1,
    week: 52 / 12,
    weekly: 52 / 12,
    day: 365.25 / 12,
    daily: 365.25 / 12,
    year: 1 / 12,
    yearly: 1 / 12,
    annual: 1 / 12,
    annually: 1 / 12,
  };
  const factor = Object.prototype.hasOwnProperty.call(monthlyFactors, period)
    ? monthlyFactors[period]
    : null;
  return factor ? listing.price * factor : null;
};

const getSecureImageUrl = (value) => {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch (error) {
    return '';
  }
};

const getDistanceMiles = (origin, destination) => {
  const coordinates = [
    origin?.latitude,
    origin?.longitude,
    destination?.latitude,
    destination?.longitude,
  ];
  if (
    !coordinates.every(Number.isFinite) ||
    Math.abs(origin.latitude) > 90 ||
    Math.abs(destination.latitude) > 90 ||
    Math.abs(origin.longitude) > 180 ||
    Math.abs(destination.longitude) > 180
  ) {
    return null;
  }

  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(destination.latitude - origin.latitude);
  const longitudeDelta = toRadians(destination.longitude - origin.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(origin.latitude)) *
      Math.cos(toRadians(destination.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  const boundedHaversine = Math.min(1, Math.max(0, haversine));
  return (
    2 *
    EARTH_RADIUS_MILES *
    Math.atan2(
      Math.sqrt(boundedHaversine),
      Math.sqrt(1 - boundedHaversine)
    )
  );
};

const getMapUrl = (listing) => {
  const query =
    listing.address ||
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
  const [source, setSource] = useState(DEFAULT_SOURCE);
  const [submittedSource, setSubmittedSource] = useState(DEFAULT_SOURCE);
  const [radiusMiles, setRadiusMiles] = useState('any');
  const [minimumRent, setMinimumRent] = useState('');
  const [maximumRent, setMaximumRent] = useState('');
  const [rentSort, setRentSort] = useState('recommended');
  const [refreshKey, setRefreshKey] = useState(0);
  const [searchLocation, setSearchLocation] = useState('');
  const [creditsRemaining, setCreditsRemaining] = useState(null);
  const [providerNotice, setProviderNotice] = useState('');
  const [providerLinks, setProviderLinks] = useState(null);
  const [manualLatitude, setManualLatitude] = useState('');
  const [manualLongitude, setManualLongitude] = useState('');
  const [manualCoordinatesError, setManualCoordinatesError] = useState('');
  const [canEnterCoordinates, setCanEnterCoordinates] = useState(false);
  const [locationRetryKey, setLocationRetryKey] = useState(0);
  const monthlyPricedListings = listings.filter(
    (listing) => getMonthlyRent(listing) !== null
  );
  const rentCurrencies = [
    ...new Set(monthlyPricedListings.map((listing) => getCurrencyCode(listing.currency))),
  ];
  const rentCurrency = rentCurrencies[0] || 'USD';
  const hasMixedCurrencies = rentCurrencies.length > 1;
  const minimumRentValue = minimumRent === '' ? null : Number(minimumRent);
  const maximumRentValue = maximumRent === '' ? null : Number(maximumRent);
  const hasInvalidRentValue =
    (minimumRent !== '' &&
      (!Number.isFinite(minimumRentValue) || minimumRentValue < 0)) ||
    (maximumRent !== '' &&
      (!Number.isFinite(maximumRentValue) || maximumRentValue < 0));
  const rentRangeError = hasInvalidRentValue
    ? 'Enter a valid non-negative monthly rent.'
    : minimumRentValue !== null &&
        maximumRentValue !== null &&
        minimumRentValue > maximumRentValue
      ? 'Minimum monthly rent cannot exceed maximum monthly rent.'
      : '';
  const hasRentRange = minimumRent !== '' || maximumRent !== '';
  const listingsWithDistance = listings.map((listing) => ({
    listing,
    monthlyRent: getMonthlyRent(listing),
    currency: getCurrencyCode(listing.currency),
    distanceMiles: coordinates
      ? getDistanceMiles(coordinates, listing)
      : null,
  }));
  const radiusFilteredListings =
    radiusMiles === 'any'
      ? listingsWithDistance
      : listingsWithDistance.filter(
          ({ distanceMiles }) =>
            distanceMiles !== null && distanceMiles <= Number(radiusMiles)
        );
  const priceFilteredListings =
    hasRentRange && !hasMixedCurrencies && !rentRangeError
      ? radiusFilteredListings.filter(
          ({ monthlyRent, currency }) =>
            monthlyRent !== null &&
            currency === rentCurrency &&
            (minimumRentValue === null || monthlyRent >= minimumRentValue) &&
            (maximumRentValue === null || monthlyRent <= maximumRentValue)
        )
      : radiusFilteredListings;
  const visibleListings = rentRangeError
    ? []
    : [...priceFilteredListings].sort((first, second) => {
        if (hasMixedCurrencies || rentSort === 'recommended') return 0;
        if (first.monthlyRent === null) return second.monthlyRent === null ? 0 : 1;
        if (second.monthlyRent === null) return -1;
        return rentSort === 'lowest'
          ? first.monthlyRent - second.monthlyRent
          : second.monthlyRent - first.monthlyRent;
      });

  useEffect(() => {
    let isActive = true;
    getBrowserLocation(LOCATION_OPTIONS)
      .then((location) => {
        if (!isActive) return;
        setCoordinates(location);
        setStatus('loading');
        setCanEnterCoordinates(false);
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

    let isActive = true;
    setStatus('loading');
    setErrorMessage('');
    setProviderLinks(null);
    setListings([]);

    requestRentals({ coordinates, source: submittedSource })
      .then((result) => {
        if (!isActive) return;
        setListings(result.listings);
        setSearchLocation(result.location || '');
        setCreditsRemaining(result.creditsRemaining);
        setProviderNotice(result.notice || '');
        setStatus('ready');
      })
      .catch((error) => {
        if (error.name === 'AbortError' || !isActive) return;
        setErrorMessage(error.message);
        setProviderLinks(
          error.buyUrl || error.upgradeUrl
            ? { buyUrl: error.buyUrl, upgradeUrl: error.upgradeUrl }
            : null
        );
        setStatus('error');
      });

    return () => {
      isActive = false;
    };
  }, [coordinates, submittedSource, refreshKey]);

  const submitSearch = () => {
    if (!coordinates) return;
    setSubmittedSource(source);
    setRefreshKey((key) => key + 1);
  };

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

    const nextCoordinates = { latitude, longitude };
    setManualCoordinatesError('');
    setErrorMessage('');
    setCoordinates(nextCoordinates);
    setCanEnterCoordinates(false);
    setSubmittedSource(source);
    setRefreshKey((key) => key + 1);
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
          <label htmlFor="rentals-source">
            Rental portal
            <select
              id="rentals-source"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              disabled={status === 'locating' || status === 'loading'}
            >
              {SOURCE_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label htmlFor="rentals-radius">
            Radius filter
            <select
              id="rentals-radius"
              value={radiusMiles}
              onChange={(event) => setRadiusMiles(event.target.value)}
              disabled={status === 'locating' || status === 'loading'}
            >
              <option value="any">Any distance</option>
              <option value="5">Within 5 miles</option>
              <option value="10">Within 10 miles</option>
              <option value="25">Within 25 miles</option>
              <option value="50">Within 50 miles</option>
            </select>
          </label>
          <button
            className="rentals-refresh"
            type="button"
            onClick={submitSearch}
            disabled={!coordinates || status === 'locating' || status === 'loading'}
          >
            Search rentals
          </button>
        </div>
      </header>

      <p className="rentals-privacy-note">
        Browser coordinates are used to resolve a nearby city or postal code;
        ListingRail searches that location, then the radius filter checks the
        returned listings with coordinates. This does not expand ListingRail’s
        search area, and results may not include every rental within the radius.
        The API key stays on the server; ListingRail charges one credit per
        returned listing, including listings filtered out here.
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
          {providerLinks?.buyUrl ? (
            <a href={providerLinks.buyUrl} target="_blank" rel="noreferrer">
              Add ListingRail credits
            </a>
          ) : null}
          {providerLinks?.upgradeUrl ? (
            <a href={providerLinks.upgradeUrl} target="_blank" rel="noreferrer">
              View ListingRail plans
            </a>
          ) : null}
          {canEnterCoordinates ? (
            <button
              type="button"
              onClick={() => setLocationRetryKey((key) => key + 1)}
            >
              Try again
            </button>
          ) : null}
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
          {coordinates && !canEnterCoordinates ? (
            <button type="button" onClick={submitSearch}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}

      {status === 'ready' ? (
        <section className="rentals-results" aria-labelledby="rentals-results-title">
          <div className="rentals-results-heading">
            <div>
              <p className="rentals-eyebrow">LISTINGRAIL RENTALS</p>
              <h2 id="rentals-results-title">Listings near you</h2>
              <p className="rentals-coordinates">
                {searchLocation}
                {coordinates
                  ? ` · ${coordinates.latitude.toFixed(3)}°, ${coordinates.longitude.toFixed(3)}°`
                  : ''}
              </p>
            </div>
            <span className="rentals-result-count">
              {visibleListings.length}{' '}
              {visibleListings.length === 1 ? 'listing' : 'listings'}
              {radiusMiles === 'any' ? '' : ` within ${radiusMiles} mi`}
              {creditsRemaining !== null
                ? ` · ${creditsRemaining} credits left`
                : ''}
            </span>
          </div>

          {providerNotice ? (
            <p className="rentals-provider-notice" role="status">
              {providerNotice}
            </p>
          ) : null}

          <div className="rentals-price-controls">
            <label htmlFor="rentals-minimum-rent">
              Minimum monthly rent ({rentCurrency})
              <input
                id="rentals-minimum-rent"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                placeholder="No minimum"
                value={minimumRent}
                onChange={(event) => setMinimumRent(event.target.value)}
                disabled={hasMixedCurrencies}
              />
            </label>
            <label htmlFor="rentals-maximum-rent">
              Maximum monthly rent ({rentCurrency})
              <input
                id="rentals-maximum-rent"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                placeholder="No maximum"
                value={maximumRent}
                onChange={(event) => setMaximumRent(event.target.value)}
                disabled={hasMixedCurrencies}
              />
            </label>
            <label htmlFor="rentals-rent-sort">
              Sort by monthly rent
              <select
                id="rentals-rent-sort"
                value={rentSort}
                onChange={(event) => setRentSort(event.target.value)}
                disabled={hasMixedCurrencies}
              >
                <option value="recommended">Recommended</option>
                <option value="lowest">Lowest to highest</option>
                <option value="highest">Highest to lowest</option>
              </select>
            </label>
          </div>
          <p className="rentals-filter-note">
            Rent ranges and sorting use estimated monthly amounts.             Daily, weekly, and yearly prices are converted; listings without a comparable rate
            cannot match a rent range.
          </p>
          {rentRangeError ? (
            <p className="rentals-filter-error" role="alert">
              {rentRangeError}
            </p>
          ) : null}
          {hasMixedCurrencies ? (
            <p className="rentals-filter-error" role="status">
              Rent filters and sorting are disabled because these results use
              multiple currencies.
            </p>
          ) : null}

          {visibleListings.length ? (
            <div className="rentals-grid">
              {visibleListings.map(({ listing, distanceMiles, monthlyRent }) => {
                const mapUrl = getMapUrl(listing);
                const photoUrl = getSecureImageUrl(listing.photo);
                return (
                  <article className="rental-card" key={listing.id}>
                    {photoUrl ? (
                      <img
                        className="rental-photo"
                        src={photoUrl}
                        alt=""
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.hidden = true;
                        }}
                      />
                    ) : null}
                    <div className="rental-card-content">
                      <div className="rental-card-topline">
                        <span className="rental-type">
                          {listing.propertyType || listing.source}
                        </span>
                      </div>
                      <p className="rental-price">
                        {formatRent(
                          listing.price,
                          listing.currency,
                          listing.pricePeriod
                        )}
                      </p>
                      {monthlyRent !== null &&
                      !['month', 'monthly'].includes(
                        String(listing.pricePeriod || '').toLowerCase()
                      ) ? (
                        <p className="rental-monthly-equivalent">
                          ≈ {formatRent(monthlyRent, listing.currency, 'month')}
                        </p>
                      ) : null}
                      <h3>{listing.title || listing.address || 'Rental listing'}</h3>
                      {listing.address && listing.address !== listing.title ? (
                        <p className="rental-address">{listing.address}</p>
                      ) : null}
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
                        {listing.area !== null ? (
                          <li>
                            {listing.area.toLocaleString()}{' '}
                            {listing.areaUnit || 'area'}
                          </li>
                        ) : null}
                        {distanceMiles !== null ? (
                          <li>{distanceMiles.toFixed(1)} mi from search point</li>
                        ) : null}
                      </ul>
                      <div className="rental-card-footer">
                        <div>
                          {formatListedDate(listing.listedDate) ? (
                            <p>{formatListedDate(listing.listedDate)}</p>
                          ) : null}
                          {listing.city || listing.region ? (
                            <p>
                              {[listing.city, listing.region]
                                .filter(Boolean)
                                .join(', ')}
                            </p>
                          ) : null}
                        </div>
                        <div className="rental-links">
                          {mapUrl ? (
                            <a
                              href={mapUrl}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`View ${listing.address || 'rental'} on map`}
                            >
                              Map
                            </a>
                          ) : null}
                          {listing.url ? (
                            <a
                              href={listing.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              View listing
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rentals-empty-state">
              <span aria-hidden="true">⌂</span>
              <h3>
                {rentRangeError
                  ? 'Correct the rent range above'
                  : hasRentRange
                    ? 'No listings match this monthly rent range'
                    : radiusMiles === 'any'
                  ? 'No rental listings found at this location'
                  : `No listings with coordinates found within ${radiusMiles} miles`}
              </h3>
              <p>
                {hasRentRange
                  ? 'Try adjusting the minimum or maximum rent. Only listings returned by ListingRail with a comparable price can match.'
                  : radiusMiles === 'any'
                  ? 'Try a different rental portal or location.'
                  : 'Try a larger radius or choose Any distance. Only listings returned by ListingRail can be checked.'}
              </p>
            </div>
          )}
          <p className="rentals-attribution">
            Listing data provided by{' '}
            <a
              href="https://listingrail.com/"
              target="_blank"
              rel="noreferrer"
            >
              ListingRail
            </a>
            .
          </p>
        </section>
      ) : null}
    </section>
  );
};

export default Rentals;
