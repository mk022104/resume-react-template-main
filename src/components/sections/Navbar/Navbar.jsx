import React, { useEffect, useRef, useState } from 'react';
import {
  Link,
  NavLink,
  Redirect,
  Route,
  Switch,
  useLocation,
} from 'react-router-dom';
import About from '../../pages/About/About';
import Contact from '../../pages/Contact/Contact';
import Portfolio from '../../pages/Portfolio/Portfolio';
import Service from '../../pages/Service/Service';
import Qualification from '../../pages/Qualification/Qualification.jsx';
import Group from '../../pages/Group/Group.js';
import Weather from '../../pages/Weather/Weather';
import Places from '../../pages/Places/Places';
import FlightDetails from '../../pages/FlightDetails/FlightDetails';
import FileConverter from '../../../pages/FileConverter/FileConverter';
import Rentals from '../../pages/Rentals/Rentals';
import Hotels from '../../pages/Hotels/Hotels';
import Restaurants from '../../pages/Restaurants/Restaurants';
import News from '../../pages/News/News';
import Stocks from '../../../pages/Stocks/Stocks';
import ResumeChecker from '../../../pages/ResumeChecker/ResumeChecker';
import AnalyticsRouteTracker from '../../Analytics/AnalyticsRouteTracker';
import './Navbar.css';
import { usePortfolioData } from '../../../context/PortfolioContext';

const NAVIGATION_ICONS = {
  '/about': '⌂',
  '/services': '✦',
  '/portfolio': '▦',
  '/qualification': '◇',
  '/contact': '↗',
  '/group': '◎',
  '/weather': '☼',
  '/places': '⌖',
  '/flight-details': '✈',
  '/file-converter': '⇩',
  '/rentals': '⌂',
  '/hotels': '▥',
  '/restaurants': '◌',
  '/news': '≡',
  '/stocks': '↗',
  '/resume-checker': '✓',
};

const updateMetaTag = (selector, attribute, value, content) => {
  let metaTag = document.head.querySelector(selector);
  if (!metaTag) {
    metaTag = document.createElement('meta');
    metaTag.setAttribute(attribute, value);
    document.head.appendChild(metaTag);
  }
  metaTag.setAttribute('content', content);
};

const RouteMetadata = () => {
  const { pathname } = useLocation();
  const { routeMetadata } = usePortfolioData();

  useEffect(() => {
    const metadata = routeMetadata[pathname.toLowerCase()] || {
      title: 'Page not found | Madhukar Ganga',
      description: 'The requested page could not be found.',
    };

    document.title = metadata.title;
    updateMetaTag(
      'meta[name="description"]',
      'name',
      'description',
      metadata.description
    );
    updateMetaTag(
      'meta[property="og:title"]',
      'property',
      'og:title',
      metadata.title
    );
    updateMetaTag(
      'meta[property="og:description"]',
      'property',
      'og:description',
      metadata.description
    );
    updateMetaTag(
      'meta[name="twitter:title"]',
      'name',
      'twitter:title',
      metadata.title
    );
    updateMetaTag(
      'meta[name="twitter:description"]',
      'name',
      'twitter:description',
      metadata.description
    );
  }, [pathname, routeMetadata]);

  return null;
};

const Navbar = () => {
  const { navigation } = usePortfolioData();
  const { pathname } = useLocation();
  const showStocksNavigation = pathname === '/stocks';
  const visibleNavigation = navigation.filter(
    (item) => item.to !== '/stocks' || showStocksNavigation
  );
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const menuButtonRef = useRef(null);
  const previousPathnameRef = useRef(pathname);

  useEffect(() => {
    const updateScrolledState = () => setIsScrolled(window.scrollY > 24);
    updateScrolledState();
    window.addEventListener('scroll', updateScrolledState, { passive: true });

    return () => window.removeEventListener('scroll', updateScrolledState);
  }, []);

  useEffect(() => {
    if (previousPathnameRef.current === pathname) return;
    previousPathnameRef.current = pathname;
    setIsMenuOpen(false);
    setIsScrolled(false);
    const mainContent = document.getElementById('main-content');
    if (mainContent && typeof mainContent.scrollIntoView === 'function') {
      const reduceMotion = window.matchMedia?.(
        '(prefers-reduced-motion: reduce)'
      ).matches;
      mainContent.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start',
      });
      mainContent.focus({ preventScroll: true });
    }
  }, [pathname]);

  const closeMenuOnEscape = (event) => {
    if (event.key === 'Escape' && isMenuOpen) {
      setIsMenuOpen(false);
      menuButtonRef.current?.focus();
    }
  };

  const handleNavigationSelect = () => {
    setIsMenuOpen(false);
    setIsScrolled(false);
  };

  return (
    <>
      <nav
        aria-label="Primary navigation"
        className={`primary-nav ${
          isScrolled ? 'primary-nav--scrolled' : ''
        }`}
        onKeyDown={closeMenuOnEscape}
      >
        <div className="primary-nav-mobile-header">
          <span className="primary-nav-label-shell text-white">
            <span className="primary-nav-label-mark" aria-hidden="true">MG</span>
            <span className="primary-nav-label primary-nav-label-text">Navigation</span>
          </span>
          <button
            ref={menuButtonRef}
            type="button"
            className="primary-nav-toggle"
            aria-controls="primary-navigation"
            aria-expanded={isMenuOpen}
            aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setIsMenuOpen((open) => !open)}
          >
            <span className="primary-nav-toggle-icon" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span aria-hidden="true">{isMenuOpen ? 'Close' : 'Menu'}</span>
          </button>
        </div>
        <div className="primary-nav-brand" aria-hidden="true">
          <span className="primary-nav-brand-mark">MG</span>
          <span className="primary-nav-brand-copy">
            <strong>Navigate</strong>
            <small>Explore the portfolio</small>
          </span>
        </div>
        <ul
          id="primary-navigation"
          className={`primary-nav-list ${
            isMenuOpen ? 'primary-nav-list--open' : ''
          }`}
        >
          {visibleNavigation.map((item) => (
            <LinkItem
              item={item}
              key={item.to}
              onSelect={handleNavigationSelect}
            />
          ))}
        </ul>
      </nav>
      <AnalyticsRouteTrackerContainer />
      <RouteMetadata />

      <div
        id="main-content"
        tabIndex="-1"
        className="main-content overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-lg shadow-slate-900/5"
      >
        <Switch>
          <Route
            exact
            path="/"
            render={({ location: routeLocation }) => (
              new URLSearchParams(routeLocation.search).has('stocks')
                ? <Redirect to="/stocks" />
                : <Redirect to={{ pathname: '/about', search: routeLocation.search }} />
            )}
          />
          <Route exact path="/about" component={About} />
          <Route exact path="/services" component={Service} />
          <Route exact path="/portfolio" component={Portfolio} />
          <Route exact path="/contact" component={Contact} />
          <Route exact path="/qualification" component={Qualification} />
          <Route exact path="/group" component={Group} />
          <Route exact path="/weather" component={Weather} />
          <Route exact path="/places" component={Places} />
          <Route exact path="/flight-details" component={FlightDetails} />
          <Route exact path="/file-converter" component={FileConverter} />
          <Route exact path="/rentals" component={Rentals} />
          <Route exact path="/hotels" component={Hotels} />
          <Route exact path="/restaurants" component={Restaurants} />
          <Route exact path="/news" component={News} />
          <Route exact path="/stocks" component={Stocks} />
          <Route exact path="/resume-checker" component={ResumeChecker} />
          <Route component={NotFoundPage} />
        </Switch>
      </div>
    </>
  );
};

const AnalyticsRouteTrackerContainer = () => {
  const location = useLocation();
  return <AnalyticsRouteTracker locationRef={location} />;
};

const NotFoundPage = () => (
  <section className="px-6 py-16 text-center" aria-labelledby="not-found-title">
    <p className="mb-2 text-sm font-semibold uppercase tracking-widest text-indigo-700">
      404
    </p>
    <h1 id="not-found-title" className="mb-3 text-2xl font-bold text-slate-900">
      Page not found
    </h1>
    <p className="mb-6 text-slate-600">
      The page may have moved or the address may be incorrect.
    </p>
    <Link
      to="/about"
      className="primary-nav-link inline-flex rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white hover:bg-indigo-800"
    >
      Return to About
    </Link>
  </section>
);

const LinkItem = ({ item, onSelect }) => {
  const { title, to } = item;

  return (
    <li className="mx-0 my-1 md:flex-shrink-0">
      <NavLink
        exact
        to={to}
        activeClassName="primary-nav-link--active"
        className="primary-nav-link"
        onClick={() => {
          onSelect();
          window.gtag?.('event', 'nav_click', {
            page_path: to,
            navigation_label: title,
          });
        }}
      >
        <span className="primary-nav-link-icon" aria-hidden="true">
          {NAVIGATION_ICONS[to] || '•'}
        </span>
        {title}
      </NavLink>
    </li>
  );
};

export default Navbar;
