import React, { useEffect, useRef, useState } from 'react';
import './FlightDetails.css';
import { searchFlightOffers } from './flightSearchApi';

const getLocalDate = (date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
};

const addDays = (date, days) => {
  const result = new Date(`${date}T12:00:00`);
  result.setDate(result.getDate() + days);
  return getLocalDate(result);
};

const formatDuration = (minutes) => {
  if (!Number.isFinite(minutes)) return 'Duration unavailable';
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return hours ? `${hours}h ${remainingMinutes}m` : `${remainingMinutes}m`;
};

const getSafeBookingUrl = (value) => {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch (error) {
    return null;
  }
};

const getSafeImageUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch (error) {
    return null;
  }
};

const RESULTS_PER_PAGE = 6;
const CABIN_CLASS_LABELS = {
  economy: 'Economy',
  'premium economy': 'Premium Economy',
  premiumeconomy: 'Premium Economy',
  business: 'Business',
  first: 'First class',
};
const CABIN_FILTERS = [
  { value: 'all', label: 'All cabin classes' },
  { value: 'economy', label: 'Economy' },
  { value: 'premium-economy', label: 'Premium Economy' },
  { value: 'business', label: 'Business' },
  { value: 'first', label: 'First class' },
];

const getCabinClasses = (offer) => {
  const classes = [
    offer.cabin_class,
    ...(Array.isArray(offer.cabin_classes) ? offer.cabin_classes : []),
    ...(Array.isArray(offer.outbound?.legs)
      ? offer.outbound.legs.map((leg) => leg.travel_class)
      : []),
    ...(Array.isArray(offer.return?.legs)
      ? offer.return.legs.map((leg) => leg.travel_class)
      : []),
  ];

  return [...new Set(classes.filter(Boolean).map((value) => {
    const normalized = String(value).trim().toLowerCase().replace(/[-_]/g, ' ');
    return CABIN_CLASS_LABELS[normalized] || CABIN_CLASS_LABELS[normalized.replace(/\s/g, '')] || value;
  }))];
};

const sortOffersByPrice = (offers, direction = 'asc') => [...offers].sort((first, second) => {
  const firstPrice = Number.isFinite(first.price) ? first.price : Number.POSITIVE_INFINITY;
  const secondPrice = Number.isFinite(second.price) ? second.price : Number.POSITIVE_INFINITY;
  return direction === 'desc' ? secondPrice - firstPrice : firstPrice - secondPrice;
});

const filterOffersByCabin = (offers, cabinClass) => {
  if (cabinClass === 'all') return offers;
  const expectedLabel = CABIN_FILTERS.find((item) => item.value === cabinClass)?.label;
  return offers.filter((offer) => getCabinClasses(offer).includes(expectedLabel));
};

const FlightSegment = ({ label, segment }) => {
  if (!segment) return null;
  const airportLabel = (name, code) => {
    if (name && code && name !== code) return `${name} (${code})`;
    return name || code || 'Airport unavailable';
  };

  return (
    <div className="flight-segment">
      <p className="flight-segment-label">{label}</p>
      <div className="flight-segment-route">
        <strong>{segment.departure}</strong>
        <span aria-hidden="true">→</span>
        <strong>{segment.arrival}</strong>
        <span className="flight-segment-duration">
          {formatDuration(segment.duration_minutes)}
        </span>
      </div>
      <p className="flight-segment-airports">
        {airportLabel(segment.departure_name, segment.departure)} to{' '}
        {airportLabel(segment.arrival_name, segment.arrival)}
      </p>
      <p className="flight-segment-times">
        Departs {segment.departure_date} at {segment.departure_time} · Arrives{' '}
        {segment.arrival_date} at {segment.arrival_time}
      </p>
      {Array.isArray(segment.legs) && segment.legs.length > 0 && (
        <ol className="flight-leg-list" aria-label={`${label} flight segments`}>
          {segment.legs.map((leg, index) => (
            <li className="flight-leg" key={`${leg.flight_number || 'leg'}-${index}`}>
              <p className="flight-leg-title">
                {leg.airline || 'Flight segment'}
                {leg.flight_number ? ` · ${leg.flight_number}` : ''}
              </p>
              <p>
                {airportLabel(leg.departure_name, leg.departure)} →{' '}
                {airportLabel(leg.arrival_name, leg.arrival)}
              </p>
              <p>
                {leg.departure_date} {leg.departure_time} → {leg.arrival_date}{' '}
                {leg.arrival_time}
                {Number.isFinite(leg.duration_minutes) &&
                  ` · ${formatDuration(leg.duration_minutes)}`}
              </p>
              {(leg.airplane || leg.travel_class || leg.legroom) && (
                <p className="flight-leg-equipment">
                  {[leg.airplane, leg.travel_class, leg.legroom].filter(Boolean).join(' · ')}
                </p>
              )}
              {Array.isArray(leg.details) && leg.details.length > 0 && (
                <ul className="flight-detail-list">
                  {leg.details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
      {Array.isArray(segment.layovers) && segment.layovers.length > 0 && (
        <ul className="flight-layover-list" aria-label={`${label} layovers`}>
          {segment.layovers.map((layover, index) => (
            <li key={`${layover.code || layover.airport}-${index}`}>
              Stop at {layover.airport}
              {layover.code ? ` (${layover.code})` : ''} · Layover{' '}
              {formatDuration(layover.duration_minutes)}
              {layover.overnight ? ' · Overnight' : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const FlightOfferCard = ({ offer }) => {
  const bookingUrl = getSafeBookingUrl(offer.booking_url);
  const airlineLogo = getSafeImageUrl(offer.airline_logo);
  const [logoFailed, setLogoFailed] = useState(false);
  const additionalDetails = (offer.other_details || []).filter(
    (detail) =>
      !offer.meal_information?.includes(detail) &&
      !offer.baggage?.split(' · ').includes(detail)
  );
  const price =
    Number.isFinite(offer.price) && offer.currency
      ? new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: offer.currency,
        }).format(offer.price)
      : 'Price unavailable';
  const cabinClasses = getCabinClasses(offer);

  return (
    <article className="flight-offer-card">
      <div className="flight-offer-topline">
        <div className="flight-offer-airline-info">
          {airlineLogo && !logoFailed && (
            <img
              alt={`${offer.airline || 'Airline'} logo`}
              className="flight-offer-airline-logo"
              decoding="async"
              loading="lazy"
              onError={() => setLogoFailed(true)}
              src={airlineLogo}
            />
          )}
          <div>
            <p className="flight-offer-airline">{offer.airline || 'Airline unavailable'}</p>
            <p className="flight-offer-numbers">
              {offer.flight_numbers?.join(' · ') || 'Flight numbers unavailable'}
            </p>
          </div>
        </div>
        <p className="flight-offer-price">{price}</p>
      </div>
      <div className="flight-offer-badges">
        <span>{offer.is_direct ? 'Nonstop' : `${offer.stops ?? '—'} stop(s)`}</span>
        <span>{formatDuration(offer.total_duration_minutes)}</span>
        {cabinClasses.length > 0 ? (
          cabinClasses.map((cabinClass) => <span key={cabinClass}>{cabinClass}</span>)
        ) : (
          <span>Cabin class unavailable</span>
        )}
        {offer.gate && <span>via {offer.gate}</span>}
      </div>
      <div className="flight-offer-itinerary">
        <FlightSegment label="Outbound" segment={offer.outbound} />
        {offer.return && <FlightSegment label="Return" segment={offer.return} />}
      </div>
      <section className="flight-offer-details" aria-label="Onboard and fare details">
        <h3>Onboard and fare details</h3>
        <p className="flight-local-time-note">
          Flight times are local to each airport.
        </p>
        <p>
          <strong>Food and drinks:</strong>{' '}
          {offer.meal_information?.length
            ? offer.meal_information.join(' · ')
            : 'Not specified in the flight data.'}
        </p>
        <p>
          <strong>Baggage:</strong>{' '}
          {offer.baggage || 'Not specified in the flight data.'}
        </p>
        {additionalDetails.length > 0 && (
          <ul className="flight-detail-list">
            {additionalDetails.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        )}
        {Number.isFinite(offer.carbon_emissions?.this_flight) && (
          <p>
            <strong>Estimated carbon emissions:</strong>{' '}
            {(offer.carbon_emissions.this_flight / 1000).toFixed(0)} kg CO₂
          </p>
        )}
      </section>
      {bookingUrl && (
        <a
          className="flight-booking-link"
          href={bookingUrl}
          target="_blank"
          rel="noreferrer"
        >
          View booking option <span aria-hidden="true">↗</span>
        </a>
      )}
    </article>
  );
};

const AirportInput = ({ id, label, value, onChange }) => {
  const [airports, setAirports] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const loadAirports = async () => {
    if (airports.length || isLoading || loadError) return;
    setIsLoading(true);
    try {
      const { default: airportData } = await import('airports');
      setAirports(
        airportData.filter(
          (airport) =>
            airport.status === 1 &&
            airport.type === 'airport' &&
            /^[A-Z]{3}$/.test(airport.iata || '')
        )
      );
    } catch (error) {
      console.error('Unable to load airport suggestions.', error);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  };

  const query = value.trim().toLowerCase();
  const matches =
    query.length < 2
      ? []
      : airports
          .filter((airport) => {
            const searchable = `${airport.name} ${airport.iata} ${airport.iso}`.toLowerCase();
            return query.split(/\s+/).every((part) => searchable.includes(part));
          })
          .slice(0, 40);

  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        autoComplete="off"
        id={id}
        list={`${id}-airports`}
        onChange={onChange}
        onFocus={loadAirports}
        placeholder="Search airport name or IATA code"
        required
        value={value}
      />
      <datalist id={`${id}-airports`}>
        {matches.map((airport) => (
          <option
            key={`${airport.iata}-${airport.name}`}
            value={`${airport.name} (${airport.iata})`}
            label={airport.iso || ''}
          />
        ))}
      </datalist>
      <span className="flight-airport-status" role={isLoading ? 'status' : undefined}>
        {isLoading ? 'Loading worldwide airport list…' : ''}
      </span>
      {loadError && (
        <span className="flight-airport-error" role="alert">
          Airport suggestions are unavailable. Enter a 3-letter IATA code.
        </span>
      )}
    </>
  );
};

const FlightDetails = () => {
  const today = getLocalDate(new Date());
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [departureDate, setDepartureDate] = useState(today);
  const [returnDate, setReturnDate] = useState(addDays(today, 7));
  const [passengers, setPassengers] = useState('1');
  const [stops, setStops] = useState('any');
  const [cabinClass, setCabinClass] = useState('all');
  const [tripType, setTripType] = useState('round-trip');
  const [results, setResults] = useState([]);
  const [priceOrder, setPriceOrder] = useState('asc');
  const [resultSummary, setResultSummary] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [airportChoices, setAirportChoices] = useState([]);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const requestController = useRef(null);

  useEffect(
    () => () => {
      requestController.current?.abort();
    },
    []
  );

  const updateAirportChoice = (field, airport) => {
    const value = airport.iata
      ? `${airport.name || airport.city} (${airport.iata})`
      : airport.name || airport.city || '';
    if (field === 'origin') setOrigin(value);
    else setDestination(value);
    setAirportChoices([]);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const airportInputPattern = /^(?:[A-Za-z]{3}|.+\([A-Za-z]{3}\))$/;
    if (!airportInputPattern.test(origin.trim()) || !airportInputPattern.test(destination.trim())) {
      setMessage('Select an airport suggestion or enter its 3-letter IATA code.');
      setStatus('error');
      return;
    }
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    setStatus('loading');
    setMessage('');
    setAirportChoices([]);
    setResults([]);
    setResultSummary(null);
    setCurrentPage(1);

    const search = {
      origin,
      destination,
      departureDate,
      ...(tripType === 'round-trip' ? { returnDate } : {}),
      passengers: Number(passengers),
      stops,
      tripType,
      ...(cabinClass !== 'all' ? { cabinClass } : {}),
    };

    try {
      const data = await searchFlightOffers(search, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (data.error) {
        setMessage(data.message || 'SerpApi could not find matching flights.');
        setAirportChoices(
          data.error === 'disambiguation_needed' && Array.isArray(data.airports)
            ? data.airports
            : []
        );
        setStatus(data.error === 'no_results' ? 'empty' : 'error');
        return;
      }
      if (!Array.isArray(data.results)) {
        throw new Error('SerpApi returned flight results in an unexpected format.');
      }
      const filteredResults = filterOffersByCabin(data.results, cabinClass);
      setResults(sortOffersByPrice(filteredResults, priceOrder));
      setResultSummary(data);
      setStatus(filteredResults.length ? 'success' : 'empty');
      if (!filteredResults.length) {
        setMessage(cabinClass === 'all'
          ? 'No flights were found for those dates. Try another date or airport.'
          : `No ${CABIN_FILTERS.find((item) => item.value === cabinClass)?.label.toLowerCase()} fares were found. Try another cabin class.`);
      }
    } catch (error) {
      if (error.name !== 'AbortError' && !controller.signal.aborted) {
        setMessage(error.message);
        setStatus('error');
      }
    } finally {
      if (requestController.current === controller) {
        requestController.current = null;
      }
    }
  };

  const updatePriceOrder = (event) => {
    const order = event.target.value;
    setPriceOrder(order);
    setResults((current) => sortOffersByPrice(current, order));
  };

  const totalPages = Math.ceil(results.length / RESULTS_PER_PAGE);
  const visibleResults = results.slice(
    (currentPage - 1) * RESULTS_PER_PAGE,
    currentPage * RESULTS_PER_PAGE
  );

  return (
    <main className="flight-details-page">
      <header className="flight-details-heading">
        <p className="flight-details-eyebrow">Compare live fares</p>
        <h1>Find your next flight</h1>
        <p className="flight-details-subtitle">
          Search flight options and compare prices from airlines and booking providers.
        </p>
      </header>

      <form className="flight-search" onSubmit={handleSubmit}>
        <fieldset className="flight-trip-type">
          <legend>Trip type</legend>
          <label className={tripType === 'round-trip' ? 'flight-radio--selected' : ''}>
            <input
              checked={tripType === 'round-trip'}
              name="tripType"
              onChange={() => setTripType('round-trip')}
              type="radio"
              value="round-trip"
            />
            Round trip
          </label>
          <label className={tripType === 'one-way' ? 'flight-radio--selected' : ''}>
            <input
              checked={tripType === 'one-way'}
              name="tripType"
              onChange={() => setTripType('one-way')}
              type="radio"
              value="one-way"
            />
            One way
          </label>
        </fieldset>

        <div className="flight-search-grid">
          <div className="flight-field">
            <AirportInput
              id="flight-origin"
              label="From"
              onChange={(event) => setOrigin(event.target.value)}
              value={origin}
            />
          </div>
          <div className="flight-field">
            <label htmlFor="flight-cabin-class">Flight category</label>
            <select
              id="flight-cabin-class"
              onChange={(event) => setCabinClass(event.target.value)}
              value={cabinClass}
            >
              {CABIN_FILTERS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </div>
          <div className="flight-field">
            <AirportInput
              id="flight-destination"
              label="To"
              onChange={(event) => setDestination(event.target.value)}
              value={destination}
            />
          </div>
          <div className="flight-field">
            <label htmlFor="flight-departure-date">Departure date</label>
            <input
              id="flight-departure-date"
              min={today}
              onChange={(event) => {
                const nextDate = event.target.value;
                setDepartureDate(nextDate);
                if (returnDate <= nextDate) setReturnDate(addDays(nextDate, 7));
              }}
              required
              type="date"
              value={departureDate}
            />
          </div>
          {tripType === 'round-trip' && (
            <div className="flight-field">
              <label htmlFor="flight-return-date">Return date</label>
              <input
                id="flight-return-date"
                min={addDays(departureDate, 1)}
                onChange={(event) => setReturnDate(event.target.value)}
                required
                type="date"
                value={returnDate}
              />
            </div>
          )}
          <div className="flight-field">
            <label htmlFor="flight-stops">Maximum stops</label>
            <select
              id="flight-stops"
              onChange={(event) => setStops(event.target.value)}
              value={stops}
            >
              <option value="any">Any number of stops</option>
              <option value="nonstop">Nonstop only</option>
              <option value="one-stop">Up to 1 stop</option>
              <option value="two-stops">Up to 2 stops</option>
            </select>
          </div>
          <div className="flight-field flight-passengers-field">
            <label htmlFor="flight-passengers">Passengers</label>
            <select
              id="flight-passengers"
              onChange={(event) => setPassengers(event.target.value)}
              value={passengers}
            >
              {Array.from({ length: 9 }, (_, index) => index + 1).map((count) => (
                <option key={count} value={count}>
                  {count} {count === 1 ? 'passenger' : 'passengers'}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="flight-search-hint">
          Search worldwide airports by name or enter a 3-letter IATA code. Select an
          airport suggestion before searching.
        </p>
        <button
          className="flight-search-button"
          type="submit"
          disabled={status === 'loading'}
        >
          {status === 'loading' ? 'Searching flights…' : 'Search flights'}
        </button>
      </form>

      {status === 'loading' && (
        <p className="flight-message" role="status">
          Searching live flight prices with SerpApi…
        </p>
      )}
      {(status === 'error' || status === 'empty') && message && (
        <p
          className={`flight-message ${
            status === 'error' ? 'flight-message--error' : ''
          }`}
          role={status === 'error' ? 'alert' : 'status'}
        >
          {message}
        </p>
      )}
      {airportChoices.length > 0 && (
        <section className="flight-airport-choices" aria-labelledby="airport-choice-title">
          <h2 id="airport-choice-title">Choose a matching airport</h2>
          <p>Choose whether to use each airport as your departure or arrival.</p>
          <ul>
            {airportChoices.map((airport, index) => (
              <li key={`${airport.iata || airport.name}-${index}`}>
                <span>
                  {airport.name || airport.city} ({airport.iata || 'Airport'})
                  {airport.country ? ` · ${airport.country}` : ''}
                </span>
                <div>
                  <button type="button" onClick={() => updateAirportChoice('origin', airport)}>
                    Use for From
                  </button>
                  <button
                    type="button"
                    onClick={() => updateAirportChoice('destination', airport)}
                  >
                    Use for To
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {status === 'success' && (
        <section className="flight-results" aria-live="polite">
          <div className="flight-results-heading">
            <div>
              <p className="flight-details-eyebrow">Available options</p>
              <h2>
                {resultSummary?.origin_resolved?.city || origin} to{' '}
                {resultSummary?.destination_resolved?.city || destination}
              </h2>
            </div>
            <p>
              {results.length} flights found
            </p>
            <label className="flight-price-filter">
              Price order
              <select
                aria-label="Flight price order"
                onChange={updatePriceOrder}
                value={priceOrder}
              >
                <option value="asc">Low to high</option>
                <option value="desc">High to low</option>
              </select>
            </label>
          </div>
          {resultSummary?.validity && (
            <p className="flight-validity">{resultSummary.validity}</p>
          )}
          <div className="flight-results-grid">
            {visibleResults.map((offer, index) => (
              <FlightOfferCard
                offer={offer}
                key={`${offer.booking_url || offer.airline}-${(currentPage - 1) * RESULTS_PER_PAGE + index}`}
              />
            ))}
          </div>
          {totalPages > 1 && (
            <nav className="flight-pagination" aria-label="Flight results pages">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              >
                Previous
              </button>
              <span>
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
              >
                Next
              </button>
            </nav>
          )}
        </section>
      )}

      <aside className="flight-data-note">
        <h2>About flight results</h2>
        <p>
          Powered by{' '}
          <a href="https://serpapi.com/google-flights-api" target="_blank" rel="noreferrer">
            SerpApi Google Flights
          </a>
          . It searches live flight offers and does not book flights. Prices and
          booking links may change.
        </p>
        <p>
        </p>
      </aside>
    </main>
  );
};

export default FlightDetails;
