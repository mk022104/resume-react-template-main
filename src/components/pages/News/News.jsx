import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FaArrowRight, FaGlobeAmericas, FaNewspaper, FaSyncAlt } from 'react-icons/fa';
import './News.css';

const COUNTRIES = [
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'IN', name: 'India', flag: '🇮🇳' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵' },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
];

const CATEGORIES = [
  { id: 'all', label: 'Top stories', query: '' },
  { id: 'technology', label: 'Technology', query: 'technology OR AI OR software' },
  { id: 'business', label: 'Business', query: 'business OR economy OR markets' },
  { id: 'politics', label: 'Politics', query: 'politics OR government OR election' },
  { id: 'science', label: 'Science', query: 'science OR research OR space' },
  { id: 'health', label: 'Health', query: 'health OR medicine OR hospital' },
  { id: 'culture', label: 'Culture', query: 'culture OR arts OR entertainment' },
  { id: 'sports', label: 'Sports', query: 'sports OR football OR basketball' },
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
  const [stories, setStories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const selectedCategory = useMemo(() => CATEGORIES.find((item) => item.id === category), [category]);

  const loadNews = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    const url = new URL('/api/news', window.location.origin);
    url.searchParams.set('country', country);
    url.searchParams.set('query', selectedCategory?.query || 'latest news');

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
  }, [country, selectedCategory]);

  useEffect(() => {
    const controller = new AbortController();
    loadNews(controller.signal);
    return () => controller.abort();
  }, [loadNews]);

  const selectedCountry = COUNTRIES.find((item) => item.code === country);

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

      <div className="news-toolbar">
        <label className="news-country-select">
          <span>Reading from</span>
          <select value={country} onChange={(event) => setCountry(event.target.value)}>
            {COUNTRIES.map((item) => <option key={item.code} value={item.code}>{item.flag} {item.name}</option>)}
          </select>
        </label>
        <button className="news-refresh" type="button" onClick={() => loadNews()} disabled={loading}>
          <FaSyncAlt className={loading ? 'news-spin' : ''} aria-hidden="true" /> Refresh
        </button>
      </div>

      <nav className="news-categories" aria-label="News categories">
        {CATEGORIES.map((item) => <button type="button" key={item.id} className={category === item.id ? 'news-category news-category--active' : 'news-category'} onClick={() => setCategory(item.id)}>{item.label}</button>)}
      </nav>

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
    </section>
  );
};

export default News;
