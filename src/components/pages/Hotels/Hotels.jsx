import React, { useEffect, useRef, useState } from 'react';
import { getBrowserLocation } from '../../common/browserLocation';
import {
  getHotelDetails,
  getRoomRates,
} from '../../../services/pilotHotelMcp';
import { searchHotels } from '../../../services/hotelbedsApi';
import './Hotels.css';

const HOTEL_DESTINATIONS = [
  { country: 'Australia', cities: ['Adelaide', 'Brisbane', 'Melbourne', 'Perth', 'Sydney'] },
  { country: 'Canada', cities: ['Calgary', 'Montreal', 'Ottawa', 'Toronto', 'Vancouver'] },
  { country: 'France', cities: ['Lyon', 'Marseille', 'Nice', 'Paris', 'Toulouse'] },
  { country: 'Germany', cities: ['Berlin', 'Cologne', 'Frankfurt', 'Hamburg', 'Munich'] },
  { country: 'India', cities: ['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai'] },
  { country: 'Italy', cities: ['Florence', 'Milan', 'Naples', 'Rome', 'Venice'] },
  { country: 'Japan', cities: ['Kyoto', 'Osaka', 'Sapporo', 'Tokyo', 'Yokohama'] },
  { country: 'Mexico', cities: ['Cancun', 'Guadalajara', 'Mexico City', 'Monterrey', 'Tulum'] },
  { country: 'Netherlands', cities: ['Amsterdam', 'Rotterdam', 'The Hague', 'Utrecht'] },
  { country: 'Norway', cities: ['Bergen', 'Oslo', 'Stavanger', 'Tromso'] },
  { country: 'Singapore', cities: ['Singapore'] },
  { country: 'Spain', cities: ['Barcelona', 'Madrid', 'Malaga', 'Seville', 'Valencia'] },
  { country: 'Thailand', cities: ['Bangkok', 'Chiang Mai', 'Pattaya', 'Phuket'] },
  { country: 'United Arab Emirates', cities: ['Abu Dhabi', 'Dubai', 'Sharjah'] },
  { country: 'United Kingdom', cities: ['Birmingham', 'Edinburgh', 'London', 'Manchester', 'Liverpool'] },
  { country: 'United States', cities: ['Atlanta', 'Boston', 'Chicago', 'Dallas', 'Los Angeles', 'Miami', 'New York', 'Orlando', 'San Francisco', 'Seattle', 'Washington'] },
];

const HOTEL_CURRENCY_BY_COUNTRY = {
  Australia: 'AUD', Brazil: 'BRL', Canada: 'CAD', China: 'CNY', Denmark: 'DKK',
  Egypt: 'EGP', France: 'EUR', Germany: 'EUR', Greece: 'EUR', India: 'INR',
  Indonesia: 'IDR', Ireland: 'EUR', Israel: 'ILS', Italy: 'EUR', Japan: 'JPY',
  Malaysia: 'MYR', Mexico: 'MXN', Netherlands: 'EUR', 'New Zealand': 'NZD',
  Norway: 'NOK', Philippines: 'PHP', Poland: 'PLN', Portugal: 'EUR', Russia: 'RUB',
  'Saudi Arabia': 'SAR', Singapore: 'SGD', 'South Africa': 'ZAR',
  'South Korea': 'KRW', Spain: 'EUR', Sweden: 'SEK', Switzerland: 'CHF',
  Taiwan: 'TWD', Thailand: 'THB', Turkey: 'TRY', 'United Arab Emirates': 'AED',
  'United Kingdom': 'GBP', 'United States': 'USD', Vietnam: 'VND',
};

const COUNTRY_CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const HOTEL_COUNTRIES = COUNTRY_CODES
  .map((code) => countryNames.of(code))
  .filter(Boolean)
  .sort((a, b) => a.localeCompare(b));
const HOTEL_CITIES = HOTEL_DESTINATIONS.flatMap(({ cities }) => cities).sort();

const getCitiesForCountry = (country) =>
  country
    ? HOTEL_DESTINATIONS.find((destination) => destination.country === country)?.cities || []
    : HOTEL_CITIES;

const getCurrencyForCountry = (country) => HOTEL_CURRENCY_BY_COUNTRY[country] || '';

const formatDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getDefaultDates = () => {
  const checkIn = new Date();
  checkIn.setDate(checkIn.getDate() + 1);
  const checkOut = new Date(checkIn);
  checkOut.setDate(checkOut.getDate() + 2);
  return { checkIn: formatDate(checkIn), checkOut: formatDate(checkOut) };
};

const getPayload = (response) => response?.data ?? response;

const getHotels = (response) => {
  const payload = getPayload(response);
  if (Array.isArray(payload)) return payload;
  const hotels =
    payload?.hotels ||
    payload?.results ||
    payload?.items ||
    payload?.data?.hotels;
  if (Array.isArray(hotels)) return hotels;
  throw new Error('SerpApi returned an unexpected hotel search response.');
};

const getNextOffset = (response) => {
  const payload = getPayload(response);
  const token =
    payload?.next_page_token ||
    payload?.nextPageToken ||
    payload?.serpapi_pagination?.next_page_token;
  if (typeof token === 'string' && token) return token;
  const value = payload?.next_offset ?? payload?.nextOffset;
  return Number.isInteger(value) && value >= 0 ? value : null;
};

const getHotelId = (hotel) =>
  hotel?.hotel_id || hotel?.id || hotel?.opaque_id || '';

const getHotelName = (hotel) =>
  hotel?.name || hotel?.hotel_name || 'Hotel name unavailable';

const getHotelPrice = (hotel) => {
  const value = hotel?.nightly_price ?? hotel?.price_per_night ?? hotel?.price;
  const amount = value && typeof value === 'object'
    ? value.amount ?? value.value ?? value.total ?? value.extracted_lowest
    : value;
  const price = typeof amount === 'string'
    ? Number(amount.replace(/[^\d.-]/g, ''))
    : Number(amount);
  return Number.isFinite(price) ? price : null;
};

const sortHotelsByPrice = (hotels, direction = 'asc') =>
  [...hotels].sort((left, right) => {
    const leftPrice = getHotelPrice(left);
    const rightPrice = getHotelPrice(right);
    if (leftPrice === null && rightPrice === null) return 0;
    if (leftPrice === null) return 1;
    if (rightPrice === null) return -1;
    return direction === 'desc'
      ? rightPrice - leftPrice
      : leftPrice - rightPrice;
  });

const getImageUrl = (value) => {
  const image = Array.isArray(value) ? value[0] : value;
  const url = typeof image === 'string' ? image : image?.url || image?.src;
  if (typeof url !== 'string') return '';
  try {
    return new URL(url).protocol === 'https:' ? url : '';
  } catch (error) {
    return '';
  }
};

const getSecureUrl = (value) => {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch (error) {
    return '';
  }
};

const getAddress = (hotel) => {
  const address = hotel?.address || hotel?.location || '';
  if (typeof address === 'string') return address;
  return [
    address?.line1,
    address?.street,
    address?.city,
    address?.region,
    address?.country,
  ]
    .filter(Boolean)
    .join(', ');
};

const getNightlyPrice = (hotel) =>
  hotel?.nightly_price ?? hotel?.price_per_night ?? hotel?.price ?? null;

const getPriceText = (value, currency) => {
  const amount =
    value && typeof value === 'object'
      ? value.amount ?? value.value ?? value.total
      : value;
  const priceCurrency =
    value && typeof value === 'object'
      ? value.currency || currency
      : currency;
  if (amount === null || amount === undefined || amount === '') return '';
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) return String(amount);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: priceCurrency || 'USD',
    }).format(numericAmount);
  } catch (error) {
    return `${numericAmount} ${priceCurrency || ''}`.trim();
  }
};

const getArray = (payload, keys) => {
  const data = getPayload(payload);
  if (Array.isArray(data)) return data;
  for (const key of keys) {
    if (Array.isArray(data?.[key])) return data[key];
  }
  return [];
};

const getHotelDetailsPayload = (response) => {
  const payload = getPayload(response);
  return payload?.hotel || payload?.details || payload;
};

const getOffers = (response) =>
  getArray(response, ['offers', 'rates', 'room_rates', 'rooms', 'results']);

const getOfferName = (offer) =>
  offer?.room_name || offer?.room_type || offer?.name || 'Room offer';

const getOfferPrice = (offer) =>
  offer?.price ?? offer?.total_price ?? offer?.amount ?? null;

const getOfferBoard = (offer) =>
  offer?.board_type?.name ||
  offer?.board_type ||
  offer?.board?.name ||
  offer?.board ||
  offer?.meal_plan ||
  offer?.meal ||
  '';

const getCancellationPolicy = (offer) => {
  const policy =
    offer?.cancellation_policy ||
    offer?.cancellation ||
    offer?.cancellationPolicy ||
    (offer?.refundable === true
      ? 'Refundable'
      : offer?.refundable === false
        ? 'Non-refundable'
        : '');
  return typeof policy === 'string'
    ? policy
    : policy?.description || policy?.text || '';
};

const formatBoard = (value) =>
  (Array.isArray(value) ? value : [value])
    .map((board) =>
      typeof board === 'string'
        ? board.replace(/[_-]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
        : board?.name
    )
    .filter(Boolean)
    .join(', ');

const HotelCard = ({ hotel, search }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [details, setDetails] = useState(null);
  const [offers, setOffers] = useState([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [ratesError, setRatesError] = useState('');
  const requestRef = useRef(null);
  const hotelId = getHotelId(hotel);

  useEffect(
    () => () => requestRef.current?.abort(),
    []
  );

  const toggleDetails = async () => {
    if (isExpanded) {
      setIsExpanded(false);
      return;
    }
    setIsExpanded(true);
    if (!hotelId || (details && offers.length)) return;

    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setDetailsError('');
    setRatesError('');
    setDetailsLoading(true);
    setRatesLoading(true);

    const results = await Promise.allSettled([
      getHotelDetails(hotelId, controller.signal),
      getRoomRates(hotelId, search, controller.signal),
    ]);

    if (controller.signal.aborted) return;
    if (results[0].status === 'fulfilled') {
      setDetails(getHotelDetailsPayload(results[0].value));
    } else {
      setDetailsError(results[0].reason.message);
    }
    if (results[1].status === 'fulfilled') {
      setOffers(getOffers(results[1].value));
    } else {
      setRatesError(results[1].reason.message);
    }
    setDetailsLoading(false);
    setRatesLoading(false);
  };

  const imageUrl = getImageUrl(
    hotel?.photos || hotel?.photo || hotel?.image || hotel?.images
  );
  const bookingUrl = getSecureUrl(hotel?.url);
  const supportsRoomDetails = hotel?.source !== 'serpapi';
  const price = getPriceText(
    getNightlyPrice(hotel),
    hotel?.currency || search?.currency
  );
  const detailPhotos = getArray(details, ['photos', 'images'])
    .map(getImageUrl)
    .filter((url) => url && url !== imageUrl);
  const amenities = getArray(details, ['amenities', 'facilities']);

  return (
    <article className="hotel-card">
      {imageUrl ? (
        <img
          className="hotel-card-image"
          src={imageUrl}
          alt={`${getHotelName(hotel)}`}
          loading="lazy"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
      <div className="hotel-card-content">
        <div className="hotel-card-heading">
          <div>
            <h2>{getHotelName(hotel)}</h2>
            {getAddress(hotel) ? (
              <p className="hotel-card-address">{getAddress(hotel)}</p>
            ) : null}
          </div>
          <div className="hotel-card-rating">
            {hotel?.guest_rating != null ? (
              <span>Guest rating {hotel.guest_rating}/10</span>
            ) : hotel?.rating !== undefined ? (
              <span>Rating {hotel.rating}</span>
            ) : hotel?.star_rating != null ? (
              <span>{hotel.star_rating} stars</span>
            ) : null}
          </div>
        </div>
        <div className="hotel-card-summary">
          <p>
            {price ? (
              <>
                <strong>{price}</strong> <span>per night</span>
              </>
            ) : (
              <span>Price not provided in search results</span>
            )}
          </p>
          <div className="hotel-card-actions">
            {bookingUrl ? (
              <a
                className="hotel-booking-link"
                href={bookingUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                View deal
              </a>
            ) : null}
            {supportsRoomDetails ? (
              <button type="button" onClick={toggleDetails} disabled={!hotelId}>
                {isExpanded ? 'Hide details and rooms' : 'Details and room offers'}
              </button>
            ) : null}
          </div>
        </div>
        {isExpanded ? (
          <div className="hotel-card-details">
            {detailsLoading ? (
              <p className="hotel-status" role="status">
                Loading hotel details and room offers…
              </p>
            ) : null}
            {detailsError ? (
              <p className="hotel-status hotel-status--error" role="alert">
                Hotel details: {detailsError}
              </p>
            ) : null}
            {details?.description ? (
              <p className="hotel-description">{details.description}</p>
            ) : null}
            {amenities.length ? (
              <div>
                <h3>Amenities</h3>
                <ul className="hotel-amenities">
                  {amenities.map((amenity, index) => (
                    <li key={`${String(amenity?.name || amenity)}-${index}`}>
                      {typeof amenity === 'string'
                        ? amenity
                        : amenity?.name || amenity?.description}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {detailPhotos.length ? (
              <div className="hotel-photo-gallery" aria-label="Hotel photos">
                {detailPhotos.map((url) => (
                  <img
                    key={url}
                    src={url}
                    alt=""
                    loading="lazy"
                  />
                ))}
              </div>
            ) : null}
            <section className="hotel-offers" aria-label="Available room offers">
              <h3>Available room offers</h3>
              {ratesLoading ? (
                <p className="hotel-status" role="status">
                  Checking room availability and prices…
                </p>
              ) : null}
              {ratesError ? (
                <p className="hotel-status hotel-status--error" role="alert">
                  Room rates: {ratesError}
                </p>
              ) : null}
              {!ratesLoading && !ratesError && offers.length === 0 ? (
                <p className="hotel-status">
                  No room offers were returned for these dates.
                </p>
              ) : null}
              {offers.map((offer, index) => {
                const offerPrice = getPriceText(
                  getOfferPrice(offer),
                  offer?.currency || hotel?.currency || search?.currency
                );
                const board = formatBoard(getOfferBoard(offer));
                const cancellation = getCancellationPolicy(offer);
                return (
                  <article
                    className="hotel-offer"
                    key={`${getOfferName(offer)}-${index}`}
                  >
                    <h4>{getOfferName(offer)}</h4>
                    <p>
                      {offerPrice ? <strong>{offerPrice}</strong> : null}
                      {board ? <span> · {board}</span> : null}
                    </p>
                    {cancellation ? <p>{cancellation}</p> : null}
                  </article>
                );
              })}
            </section>
          </div>
        ) : null}
      </div>
    </article>
  );
};

const Hotels = () => {
  const defaultDates = getDefaultDates();
  const [form, setForm] = useState({
    city: '',
    country: '',
    location: '',
    checkIn: defaultDates.checkIn,
    checkOut: defaultDates.checkOut,
    guests: '2',
    rooms: '1',
    currency: 'USD',
  });
  const [hotels, setHotels] = useState([]);
  const [nextOffset, setNextOffset] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [priceOrder, setPriceOrder] = useState('asc');
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [coordinates, setCoordinates] = useState(null);
  const [locationStatus, setLocationStatus] = useState('');
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [citySuggestions, setCitySuggestions] = useState([]);
  const [citySuggestionsLoading, setCitySuggestionsLoading] = useState(false);
  const searchRef = useRef(null);
  const controllerRef = useRef(null);
  const requestIdRef = useRef(0);
  const availableCities = getCitiesForCountry(form.country);
  const cityOptions = [...new Set([
    ...availableCities,
    ...citySuggestions.map((suggestion) => suggestion.city).filter(Boolean),
  ])].sort();

  useEffect(
    () => () => controllerRef.current?.abort(),
    []
  );

  useEffect(() => {
    const query = form.location.trim();
    if (query.length < 3) {
      setLocationSuggestions([]);
      setSuggestionsLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSuggestionsLoading(true);
      try {
        const response = await fetch(
          `/api/hotels?mode=location-suggestions&q=${encodeURIComponent(query)}`,
          { signal: controller.signal }
        );
        const data = await response.json().catch(() => null);
        if (response.ok && Array.isArray(data?.suggestions)) {
          setLocationSuggestions(data.suggestions);
        } else {
          setLocationSuggestions([]);
        }
      } catch (error) {
        if (error.name !== 'AbortError') setLocationSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setSuggestionsLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [form.location]);

  useEffect(() => {
    const query = form.city.trim();
    if (!form.country || query.length < 3) {
      setCitySuggestions([]);
      setCitySuggestionsLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCitySuggestionsLoading(true);
      try {
        const response = await fetch(
          `/api/hotels?mode=location-suggestions&q=${encodeURIComponent(query)}&country=${encodeURIComponent(form.country)}`,
          { signal: controller.signal }
        );
        const data = await response.json().catch(() => null);
        if (response.ok && Array.isArray(data?.suggestions)) {
          setCitySuggestions(data.suggestions);
        } else {
          setCitySuggestions([]);
        }
      } catch (error) {
        if (error.name !== 'AbortError') setCitySuggestions([]);
      } finally {
        if (!controller.signal.aborted) setCitySuggestionsLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [form.city, form.country]);

  const updateForm = (event) => {
    const { name, value } = event.target;
    setForm((current) => {
      if (name === 'country') {
        const countryCities = getCitiesForCountry(value);
        return {
          ...current,
          country: value,
          city: countryCities.includes(current.city) ? current.city : '',
          currency: getCurrencyForCountry(value) || current.currency,
        };
      }
      return { ...current, [name]: value };
    });
    if (['city', 'country', 'location'].includes(name)) setCoordinates(null);
  };

  const useMyLocation = async () => {
    setLocationStatus('Finding your location…');
    setErrorMessage('');
    try {
      const location = await getBrowserLocation({
        forceRefresh: true,
        enableHighAccuracy: false,
        maximumAge: 300000,
        timeout: 10000,
      });
      setCoordinates(location);
      setForm((current) => ({ ...current, city: '', country: '', location: '' }));
      setLocationStatus('Browser location selected · 10-mile radius');
    } catch (error) {
      setLocationStatus('');
      setErrorMessage(error.message || 'Browser location could not be determined.');
    }
  };

  const loadPage = async (arguments_, offset, append) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setErrorMessage('');
    setLoading(!append);
    setLoadingMore(append);
    try {
      const requestArguments = { ...arguments_, offset };
      if (typeof offset === 'string') requestArguments.next_page_token = offset;
      const response = await searchHotels(requestArguments, controller.signal);
      if (requestId !== requestIdRef.current) return;
      const page = getHotels(response);
      setHotels((current) =>
        sortHotelsByPrice(append ? [...current, ...page] : page, priceOrder)
      );
      setNextOffset(getNextOffset(response));
      setHasSearched(true);
    } catch (error) {
      if (error.name === 'AbortError' || requestId !== requestIdRef.current) {
        return;
      }
      setErrorMessage(error.message || 'Hotel search failed. Please try again.');
      if (!append) setHotels([]);
      setNextOffset(null);
      setHasSearched(true);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  };

  const updatePriceOrder = (event) => {
    const order = event.target.value;
    setPriceOrder(order);
    setHotels((current) => sortHotelsByPrice(current, order));
  };

  const submitSearch = async (event) => {
    event.preventDefault();
    const location = [form.location, form.city, form.country]
      .map((value) => value.trim())
      .filter(Boolean)
      .join(', ');
    if (!location && !coordinates) {
      setErrorMessage('Enter a worldwide address or select browser location.');
      return;
    }
    if (!form.checkIn || !form.checkOut || form.checkIn >= form.checkOut) {
      setErrorMessage('Check-out must be after check-in.');
      return;
    }

    const arguments_ = {
      location,
      check_in: form.checkIn,
      check_out: form.checkOut,
      guests: Number(form.guests),
      rooms: Number(form.rooms),
      currency: form.currency.toUpperCase(),
      ...(coordinates || {}),
      radiusMiles: 10,
      limit: 10,
    };
    searchRef.current = arguments_;
    setHotels([]);
    setNextOffset(null);
    setHasSearched(false);
    await loadPage(arguments_, 0, false);
  };

  const loadMore = () => {
    if (searchRef.current && nextOffset !== null) {
      loadPage(searchRef.current, nextOffset, true);
    }
  };

  return (
    <section className="hotels-page" aria-labelledby="hotels-title">
      <header className="hotels-heading">
        <p className="hotels-eyebrow">Google Hotels via SerpApi</p>
        <h1 id="hotels-title">Find your next hotel</h1>
        <p className="hotels-subtitle">
          Search worldwide stays or hotels within 10 miles of your browser location.
        </p>
      </header>

      <form className="hotels-search" onSubmit={submitSearch}>
        <div className="hotels-form-grid">
          <label>
            City
            <input
              name="city"
              value={form.city}
              onChange={updateForm}
              autoComplete="address-level2"
              aria-label="City"
              list="hotel-city-options"
              placeholder={form.country ? 'Start typing a city' : 'e.g. Tokyo'}
              aria-autocomplete="list"
            />
            <datalist id="hotel-city-options">
              {cityOptions.map((city) => (
                <option key={city} value={city} />
              ))}
            </datalist>
            {citySuggestionsLoading ? (
              <span className="hotels-field-hint" role="status">
                Finding cities in {form.country}…
              </span>
            ) : null}
          </label>
          <label>
            Country
            <select
              name="country"
              value={form.country}
              onChange={updateForm}
              autoComplete="country-name"
              aria-label="Country"
            >
              <option value="">Select a country (optional)</option>
              {HOTEL_COUNTRIES.map((country) => (
                <option key={country} value={country}>{country}</option>
              ))}
            </select>
            <span className="hotels-field-hint">
              All countries are available; mapped destinations appear in City.
            </span>
          </label>
          <label className="hotels-location-field">
            Area, address, or landmark
            <input
              name="location"
              value={form.location}
              onChange={updateForm}
              autoComplete="street-address"
              placeholder="Optional neighborhood or place"
              aria-autocomplete="list"
              aria-controls="hotel-location-suggestions"
            />
            {suggestionsLoading ? (
              <span className="hotels-field-hint" role="status">
                Finding matching addresses…
              </span>
            ) : null}
            {locationSuggestions.length ? (
              <div
                id="hotel-location-suggestions"
                className="hotels-location-suggestions"
                role="listbox"
                aria-label="Matching addresses"
              >
                {locationSuggestions.map((suggestion) => (
                  <button
                    key={`${suggestion.displayName}-${suggestion.latitude}`}
                    type="button"
                    role="option"
                    aria-selected="false"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setForm((current) => ({
                        ...current,
                        location: suggestion.displayName,
                      }));
                      setCoordinates(null);
                      setLocationSuggestions([]);
                    }}
                  >
                    {suggestion.displayName}
                  </button>
                ))}
              </div>
            ) : null}
            <button
              className="hotels-location-button"
              type="button"
              onClick={useMyLocation}
              disabled={loading}
            >
              Use my location
            </button>
            {locationStatus ? (
              <span className="hotels-field-hint" role="status">
                {locationStatus}
              </span>
            ) : null}
          </label>
          <label>
            Check-in
            <input
              type="date"
              name="checkIn"
              value={form.checkIn}
              onChange={updateForm}
              required
            />
          </label>
          <label>
            Check-out
            <input
              type="date"
              name="checkOut"
              value={form.checkOut}
              onChange={updateForm}
              required
            />
          </label>
          <label>
            Guests
            <input
              type="number"
              name="guests"
              value={form.guests}
              onChange={updateForm}
              min="1"
              required
            />
          </label>
          <label>
            Rooms
            <input
              type="number"
              name="rooms"
              value={form.rooms}
              onChange={updateForm}
              min="1"
              required
            />
          </label>
          <label>
            Currency
            <input
              name="currency"
              value={form.currency}
              onChange={updateForm}
              minLength="3"
              maxLength="3"
              pattern="[A-Za-z]{3}"
              required
              aria-label="Currency"
              aria-describedby="hotels-currency-hint"
            />
            <span id="hotels-currency-hint" className="hotels-field-hint">
              Automatically updated from the selected country; editable if needed.
            </span>
          </label>
        </div>
        <button className="hotels-search-button" type="submit" disabled={loading}>
          {loading ? 'Searching hotels…' : 'Search hotels'}
        </button>
      </form>

      {errorMessage ? (
        <p className="hotel-status hotel-status--error" role="alert">
          {errorMessage}
        </p>
      ) : null}
      {loading ? (
        <p className="hotel-status" role="status">
            Searching Google Hotels for available stays…
        </p>
      ) : null}
      {hasSearched && !loading && !errorMessage && hotels.length === 0 ? (
        <p className="hotel-status">No hotels found. Try a nearby city or area.</p>
      ) : null}
      {hotels.length ? (
        <section className="hotels-results" aria-labelledby="hotels-results-title">
          <div className="hotels-results-heading">
            <h2 id="hotels-results-title">Hotel results</h2>
            <label className="hotels-price-filter">
              Price order
              <select
                aria-label="Hotel price order"
                value={priceOrder}
                onChange={updatePriceOrder}
              >
                <option value="asc">Low to high</option>
                <option value="desc">High to low</option>
              </select>
            </label>
          </div>
          <div className="hotels-results-list">
            {hotels.map((hotel, index) => (
              <HotelCard
                key={`${getHotelId(hotel) || getHotelName(hotel)}-${index}`}
                hotel={hotel}
                search={searchRef.current}
              />
            ))}
          </div>
        </section>
      ) : null}
      {nextOffset !== null && hotels.length ? (
        <button
          className="hotels-more-button"
          type="button"
          onClick={loadMore}
          disabled={loadingMore}
        >
          {loadingMore ? 'Loading more hotels…' : 'Load more hotels'}
        </button>
      ) : null}
    </section>
  );
};

export default Hotels;
