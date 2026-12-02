import React, { useEffect, useRef, useState } from 'react';
import './FlightDetails.css';
import airportSuggestions from './airportSuggestions';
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

const FlightSegment = ({ label, segment }) => {
  if (!segment) return null;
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
      <p className="flight-segment-times">
        {segment.departure_date} · {segment.departure_time} – {segment.arrival_time}
      </p>
      {Array.isArray(segment.legs) && segment.legs.length > 1 && (
        <p className="flight-segment-stops">
          {segment.legs.map((leg) => leg.flight_number).filter(Boolean).join(' · ')}
        </p>
      )}
    </div>
  );
};

const FlightOfferCard = ({ offer }) => {
  const bookingUrl = getSafeBookingUrl(offer.booking_url);
  const price =
    Number.isFinite(offer.price) && offer.currency
      ? new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: offer.currency,
        }).format(offer.price)
      : 'Price unavailable';

  return (
    <article className="flight-offer-card">
      <div className="flight-offer-topline">
        <div>
          <p className="flight-offer-airline">{offer.airline || 'Airline unavailable'}</p>
          <p className="flight-offer-numbers">
            {offer.flight_numbers?.join(' · ') || 'Flight numbers unavailable'}
          </p>
        </div>
        <p className="flight-offer-price">{price}</p>
      </div>
      <div className="flight-offer-badges">
        <span>{offer.is_direct ? 'Nonstop' : `${offer.stops ?? '—'} stop(s)`}</span>
        <span>{formatDuration(offer.total_duration_minutes)}</span>
        {offer.gate && <span>via {offer.gate}</span>}
      </div>
      <div className="flight-offer-itinerary">
        <FlightSegment label="Outbound" segment={offer.outbound} />
        {offer.return && <FlightSegment label="Return" segment={offer.return} />}
      </div>
      {offer.baggage && (
        <p className="flight-offer-baggage">
          <strong>Baggage:</strong> {offer.baggage}
        </p>
      )}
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

const AirportDatalist = ({ id }) => (
  <datalist id={id}>
    {airportSuggestions.map((airport) => (
      <React.Fragment key={airport.iata}>
        <option
          value={`${airport.name} (${airport.iata})`}
          label={`${airport.city}, ${airport.country}`}
        />
        {airport.city !== airport.name && (
          <option
            value={`${airport.city} (${airport.iata})`}
            label={`${airport.name}, ${airport.country}`}
          />
        )}
      </React.Fragment>
    ))}
  </datalist>
);

const FlightDetails = () => {
  const today = getLocalDate(new Date());
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [departureDate, setDepartureDate] = useState(today);
  const [returnDate, setReturnDate] = useState(addDays(today, 7));
  const [passengers, setPassengers] = useState('1');
  const [tripType, setTripType] = useState('round-trip');
  const [results, setResults] = useState([]);
  const [resultSummary, setResultSummary] = useState(null);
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
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    setStatus('loading');
    setMessage('');
    setAirportChoices([]);
    setResults([]);
    setResultSummary(null);

    const search = {
      origin,
      destination,
      departureDate,
      ...(tripType === 'round-trip' ? { returnDate } : {}),
      passengers: Number(passengers),
      tripType,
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
      setResults(data.results);
      setResultSummary(data);
      setStatus(data.results.length ? 'success' : 'empty');
      if (!data.results.length) {
        setMessage('No flights were found for those dates. Try another date or airport.');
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
            <label htmlFor="flight-origin">From</label>
            <input
              autoComplete="off"
              id="flight-origin"
              list="flight-origin-airports"
              onChange={(event) => setOrigin(event.target.value)}
              placeholder="Airport, city, or IATA code"
              required
              value={origin}
            />
            <AirportDatalist id="flight-origin-airports" />
          </div>
          <div className="flight-field">
            <label htmlFor="flight-destination">To</label>
            <input
              autoComplete="off"
              id="flight-destination"
              list="flight-destination-airports"
              onChange={(event) => setDestination(event.target.value)}
              placeholder="Airport, city, or IATA code"
              required
              value={destination}
            />
            <AirportDatalist id="flight-destination-airports" />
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
          Start typing to see popular airport suggestions, or enter any airport,
          city, or IATA code.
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
              {resultSummary?.total_available ?? results.length} flights found
            </p>
          </div>
          {resultSummary?.validity && (
            <p className="flight-validity">{resultSummary.validity}</p>
          )}
          <div className="flight-results-grid">
            {results.map((offer, index) => (
              <FlightOfferCard
                offer={offer}
                key={`${offer.booking_url || offer.airline}-${index}`}
              />
            ))}
          </div>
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
