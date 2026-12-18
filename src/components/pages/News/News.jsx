import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FaArrowRight, FaGlobeAmericas, FaNewspaper, FaSyncAlt } from 'react-icons/fa';
import './News.css';
import FinancePanel from './FinancePanel';

const COUNTRY_CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const toFlag = (code) => code.split('').map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0))).join('');
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const COUNTRIES = COUNTRY_CODES
  .map((code) => ({ code, name: countryNames.of(code) || code, flag: toFlag(code) }))
  .sort((first, second) => first.name.localeCompare(second.name));

const CATEGORIES = [
  { id: 'all', label: 'Top stories', query: '' },
  { id: 'technology', label: 'Technology', query: 'technology OR AI OR software' },
  { id: 'business', label: 'Business', query: 'business OR economy OR markets' },
  { id: 'politics', label: 'Politics', query: 'politics OR government OR election' },
  { id: 'science', label: 'Science', query: 'science OR research OR space' },
  { id: 'health', label: 'Health', query: 'health OR medicine OR hospital' },
  { id: 'culture', label: 'Culture', query: 'culture OR arts OR entertainment' },
  { id: 'sports', label: 'Sports', query: 'sports OR football OR basketball' },
  { id: 'finance', label: 'Finance', query: '' },
];

const FEATURED_CATEGORIES = CATEGORIES.slice(0, 3);
const MORE_CATEGORIES = CATEGORIES.slice(3);

const INDIA_LANGUAGES = [
  { code: 'en', name: 'English' }, { code: 'hi', name: 'हिन्दी · Hindi' },
  { code: 'te', name: 'తెలుగు · Telugu' }, { code: 'ta', name: 'தமிழ் · Tamil' },
  { code: 'bn', name: 'বাংলা · Bengali' }, { code: 'mr', name: 'मराठी · Marathi' },
  { code: 'gu', name: 'ગુજરાતી · Gujarati' }, { code: 'kn', name: 'ಕನ್ನಡ · Kannada' },
  { code: 'ml', name: 'മലയാളം · Malayalam' }, { code: 'pa', name: 'ਪੰਜਾਬੀ · Punjabi' },
  { code: 'or', name: 'ଓଡ଼ିଆ · Odia' }, { code: 'as', name: 'অসমীয়া · Assamese' },
];

const INDIA_REGIONS = [
  { code: 'all', name: 'All India', language: 'en' },
  { code: 'andhra-pradesh', name: 'Andhra Pradesh', language: 'te' },
  { code: 'arunachal-pradesh', name: 'Arunachal Pradesh', language: 'en' },
  { code: 'assam', name: 'Assam', language: 'as' },
  { code: 'bihar', name: 'Bihar', language: 'hi' },
  { code: 'chhattisgarh', name: 'Chhattisgarh', language: 'hi' },
  { code: 'goa', name: 'Goa', language: 'en' },
  { code: 'gujarat', name: 'Gujarat', language: 'gu' },
  { code: 'haryana', name: 'Haryana', language: 'hi' },
  { code: 'himachal-pradesh', name: 'Himachal Pradesh', language: 'hi' },
  { code: 'jharkhand', name: 'Jharkhand', language: 'hi' },
  { code: 'karnataka', name: 'Karnataka', language: 'kn' },
  { code: 'kerala', name: 'Kerala', language: 'ml' },
  { code: 'madhya-pradesh', name: 'Madhya Pradesh', language: 'hi' },
  { code: 'maharashtra', name: 'Maharashtra', language: 'mr' },
  { code: 'manipur', name: 'Manipur', language: 'en' },
  { code: 'meghalaya', name: 'Meghalaya', language: 'en' },
  { code: 'mizoram', name: 'Mizoram', language: 'en' },
  { code: 'nagaland', name: 'Nagaland', language: 'en' },
  { code: 'odisha', name: 'Odisha', language: 'or' },
  { code: 'punjab', name: 'Punjab', language: 'pa' },
  { code: 'rajasthan', name: 'Rajasthan', language: 'hi' },
  { code: 'sikkim', name: 'Sikkim', language: 'en' },
  { code: 'tamil-nadu', name: 'Tamil Nadu', language: 'ta' },
  { code: 'telangana', name: 'Telangana', language: 'te' },
  { code: 'tripura', name: 'Tripura', language: 'bn' },
  { code: 'uttar-pradesh', name: 'Uttar Pradesh', language: 'hi' },
  { code: 'uttarakhand', name: 'Uttarakhand', language: 'hi' },
  { code: 'west-bengal', name: 'West Bengal', language: 'bn' },
  { code: 'delhi', name: 'Delhi · National Capital Territory', language: 'hi' },
  { code: 'jammu-and-kashmir', name: 'Jammu and Kashmir', language: 'hi' },
  { code: 'ladakh', name: 'Ladakh', language: 'hi' },
];

const FALLBACK_STORIES = [
  { title: 'Global news at a glance', source: 'Google News', publishedAt: new Date().toISOString(), url: 'https://news.google.com/' },
  { title: 'Choose a country and topic to personalize your daily briefing', source: 'Google News', publishedAt: new Date().toISOString(), url: 'https://news.google.com/' },
];

const formatDate = (value) => {
  if (!value) return 'Just now';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Recently' : parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const sourceName = (story) => story.source || 'Google News';

const News = () => {
  const [country, setCountry] = useState('US');
  const [category, setCategory] = useState('all');
  const [indiaRegion, setIndiaRegion] = useState('all');
  const [indiaLanguage, setIndiaLanguage] = useState('en');
  const [stories, setStories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [isCountryMenuOpen, setIsCountryMenuOpen] = useState(false);
  const [isMoreCategoriesOpen, setIsMoreCategoriesOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const countryPickerRef = useRef(null);
  const selectedCategory = useMemo(() => CATEGORIES.find((item) => item.id === category), [category]);
  const selectedCountry = COUNTRIES.find((item) => item.code === country);
  const selectedIndiaRegion = INDIA_REGIONS.find((item) => item.code === indiaRegion);
  const filteredCountries = useMemo(() => {
    const search = countrySearch.trim().toLowerCase();
    if (!search) return COUNTRIES;
    return COUNTRIES.filter((item) => item.name.toLowerCase().includes(search) || item.code.toLowerCase() === search);
  }, [countrySearch]);

  useEffect(() => {
    const closeCountryMenu = (event) => {
      if (!countryPickerRef.current?.contains(event.target)) setIsCountryMenuOpen(false);
    };
    document.addEventListener('mousedown', closeCountryMenu);
    return () => document.removeEventListener('mousedown', closeCountryMenu);
  }, []);

  const loadNews = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    const url = new URL('/api/news', window.location.origin);
    url.searchParams.set('country', country);
    url.searchParams.set('query', selectedCategory?.query || 'latest news');
    url.searchParams.set('language', country === 'IN' ? indiaLanguage : 'en');
    if (country === 'IN' && selectedIndiaRegion?.code !== 'all') {
      url.searchParams.set('region', selectedIndiaRegion.name);
    }

    try {
      const response = await fetch(url.toString(), { signal });
      if (!response.ok) throw new Error('News feed unavailable');
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'News feed unavailable');
      const nextStories = Array.isArray(payload.stories) ? payload.stories : [];
      setStories(nextStories);
      setLastUpdated(new Date());
      if (!nextStories.length) setError('No matching stories in the last 24 hours. Try another topic.');
    } catch (requestError) {
      if (requestError.name === 'AbortError') return;
      setStories(FALLBACK_STORIES);
      setError('Live news is temporarily unavailable. Showing a helpful starting point.');
    } finally {
      setLoading(false);
    }
  }, [country, indiaLanguage, selectedCategory, selectedIndiaRegion]);

  useEffect(() => {
    const controller = new AbortController();
    loadNews(controller.signal);
    return () => controller.abort();
  }, [loadNews]);

  return (
    <section className="news-page" aria-labelledby="news-title">
      <header className="news-hero">
        <div className="news-hero-copy">
          <p className="news-kicker"><FaGlobeAmericas aria-hidden="true" /> Google News briefing · Fresh publisher stories</p>
          <h1 id="news-title">The world, <em>in focus.</em></h1>
          <p className="news-intro">A calm, focused view of what matters today — filtered by the places and subjects you care about.</p>
        </div>
        <div className="news-hero-mark" aria-hidden="true"><FaNewspaper /></div>
      </header>

      <div className={country === 'IN' ? 'news-toolbar news-toolbar--india' : 'news-toolbar'}>
        <div className="news-filter-row">
          <div className="news-country-picker" ref={countryPickerRef}>
          <span className="news-country-label">Reading from</span>
          <button className="news-country-trigger" type="button" aria-haspopup="listbox" aria-expanded={isCountryMenuOpen} onClick={() => setIsCountryMenuOpen((open) => !open)}>
            <span><span aria-hidden="true">{selectedCountry?.flag}</span> {selectedCountry?.name}</span>
            <span className="news-country-chevron" aria-hidden="true">⌄</span>
          </button>
          {isCountryMenuOpen && (
            <div className="news-country-menu">
              <label className="news-country-search-label">
                <span className="sr-only">Search countries</span>
                <input autoFocus type="search" value={countrySearch} onChange={(event) => setCountrySearch(event.target.value)} placeholder="Search countries…" />
              </label>
              <div className="news-country-options" role="listbox" aria-label="Countries">
                {filteredCountries.map((item) => (
                  <button className="news-country-option" type="button" role="option" aria-selected={item.code === country} key={item.code} onClick={() => { setCountry(item.code); setCountrySearch(''); setIsCountryMenuOpen(false); }}>
                    <span aria-hidden="true">{item.flag}</span><span>{item.name}</span><span className="news-country-code">{item.code}</span>
                  </button>
                ))}
                {!filteredCountries.length && <p className="news-country-empty">No countries found.</p>}
              </div>
            </div>
          )}
          </div>
          {country === 'IN' && (
            <div className="news-india-filters">
            <label className="news-inline-filter">
              <span>Indian state / region</span>
              <select value={indiaRegion} onChange={(event) => { const nextRegion = INDIA_REGIONS.find((item) => item.code === event.target.value); setIndiaRegion(event.target.value); setIndiaLanguage(nextRegion?.language || 'en'); }}>
                {INDIA_REGIONS.map((region) => <option key={region.code} value={region.code}>{region.name}</option>)}
              </select>
            </label>
            <label className="news-inline-filter">
              <span>News language</span>
              <select value={indiaLanguage} onChange={(event) => setIndiaLanguage(event.target.value)}>
                {INDIA_LANGUAGES.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}
              </select>
            </label>
            </div>
          )}
        </div>
        <button className="news-refresh" type="button" onClick={() => loadNews()} disabled={loading}>
          <FaSyncAlt className={loading ? 'news-spin' : ''} aria-hidden="true" /> Refresh
        </button>
      </div>

      <nav className="news-categories" aria-label="News categories">
        {FEATURED_CATEGORIES.map((item) => (
          <button type="button" key={item.id} className={category === item.id ? 'news-category news-category--active' : 'news-category'} onClick={() => { setCategory(item.id); setIsMoreCategoriesOpen(false); }}>{item.label}</button>
        ))}
        <div className="news-more-categories">
          <button type="button" className={MORE_CATEGORIES.some((item) => item.id === category) ? 'news-category news-category--active' : 'news-category'} aria-haspopup="menu" aria-expanded={isMoreCategoriesOpen} onClick={() => setIsMoreCategoriesOpen((open) => !open)}>More <span aria-hidden="true">⌄</span></button>
          {isMoreCategoriesOpen ? (
            <div className="news-more-menu" role="menu" aria-label="More news categories">
              {MORE_CATEGORIES.map((item) => (
                <button type="button" role="menuitem" key={item.id} className={category === item.id ? 'news-more-option news-more-option--active' : 'news-more-option'} onClick={() => { setCategory(item.id); setIsMoreCategoriesOpen(false); }}>{item.label}</button>
              ))}
            </div>
          ) : null}
        </div>
      </nav>

      {category === 'finance' ? <FinancePanel /> : null}

      {category !== 'finance' ? <>
      <div className="news-results-heading">
        <div><p className="news-section-label">Your daily read</p><h2>{selectedCountry?.flag} {selectedCategory?.label} in {selectedCountry?.name}</h2></div>
        <span className="news-count">{loading ? 'Updating…' : `${stories.length} stories`}</span>
      </div>

      {error && <p className="news-status" role="status">{error}</p>}
      {loading && <div className="news-skeletons" aria-label="Loading news"><span /><span /><span /></div>}
      {!loading && <div className="news-grid">{stories.map((story, index) => (
        <article className="news-card" key={`${story.url}-${index}`}>
          <div className="news-card-top"><span className="news-card-number">{String(index + 1).padStart(2, '0')}</span><span className="news-source">{sourceName(story)}</span></div>
          <h3>{story.title || 'Untitled story'}</h3>
          <div className="news-card-footer"><span>{formatDate(story.publishedAt)}</span><a href={story.url} target="_blank" rel="noreferrer">Read story <FaArrowRight aria-hidden="true" /></a></div>
        </article>
      ))}</div>}
      <p className="news-attribution">Powered by <a href="https://news.google.com/" target="_blank" rel="noreferrer">Google News RSS</a>{lastUpdated ? ` · Refreshed ${lastUpdated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}</p>
      </> : null}
    </section>
  );
};

export default News;
