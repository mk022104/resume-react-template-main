import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Navbar from './Navbar';

test('renders Navbar component with navigation links', () => {
  render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>
  );
  expect(screen.getByText('About')).toBeInTheDocument();
  expect(screen.getByText('Services')).toBeInTheDocument();
  expect(screen.getByText('Portfolio')).toBeInTheDocument();
  expect(screen.getByText('Education')).toBeInTheDocument();
  expect(screen.getByText('Contact')).toBeInTheDocument();
  expect(screen.getByText('Info')).toBeInTheDocument();
  expect(screen.getByText('Weather')).toBeInTheDocument();
  expect(screen.getByText('Places to Visit')).toBeInTheDocument();
  expect(screen.getByText('Flight details')).toBeInTheDocument();
  expect(screen.getByText('Hotels')).toBeInTheDocument();
  expect(screen.getByText('Restaurants')).toBeInTheDocument();
  expect(screen.getByText('Places to Visit')).toBeInTheDocument();
});

test('exposes an accessible mobile menu toggle', () => {
  render(
    <MemoryRouter initialEntries={['/about']}>
      <Navbar />
    </MemoryRouter>
  );

  expect(screen.getByText('Navigation')).toHaveClass('primary-nav-label');

  const menuButton = screen.getByRole('button', {
    name: 'Open navigation menu',
  });
  expect(menuButton).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(menuButton);
  expect(menuButton).toHaveAttribute('aria-expanded', 'true');
});

test('changes navigation color after scrolling', () => {
  render(
    <MemoryRouter initialEntries={['/about']}>
      <Navbar />
    </MemoryRouter>
  );

  Object.defineProperty(window, 'scrollY', { configurable: true, value: 80 });
  fireEvent.scroll(window);

  expect(
    screen.getByRole('navigation', { name: 'Primary navigation' })
  ).toHaveClass('primary-nav--scrolled');
});

test('returns navigation to its normal background when a link is clicked', () => {
  render(
    <MemoryRouter initialEntries={['/about']}>
      <Navbar />
    </MemoryRouter>
  );

  Object.defineProperty(window, 'scrollY', { configurable: true, value: 80 });
  fireEvent.scroll(window);
  fireEvent.click(screen.getByRole('link', { name: 'Services' }));

  expect(
    screen.getByRole('navigation', { name: 'Primary navigation' })
  ).not.toHaveClass('primary-nav--scrolled');

  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
});

test('mobile navigation lands on the selected page content', async () => {
  const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
  const originalGeolocationDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'geolocation'
  );
  const scrollIntoView = jest.fn();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: scrollIntoView,
  });
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (success, error) => error({ code: 1 }),
    },
  });

  render(
    <MemoryRouter initialEntries={['/about']}>
      <Navbar />
    </MemoryRouter>
  );

  const menuButton = screen.getByRole('button', {
    name: 'Open navigation menu',
  });
  fireEvent.click(menuButton);
  fireEvent.click(screen.getByRole('link', { name: 'Weather' }));

  expect(
    await screen.findByRole('heading', {
      name: 'Weather, right where you are.',
    })
  ).toBeInTheDocument();
  await screen.findByRole('alert');
  expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  expect(scrollIntoView).toHaveBeenCalledWith({
    behavior: 'smooth',
    block: 'start',
  });

  if (originalScrollIntoView) {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: originalScrollIntoView,
    });
  } else {
    delete HTMLElement.prototype.scrollIntoView;
  }
  if (originalGeolocationDescriptor) {
    Object.defineProperty(
      navigator,
      'geolocation',
      originalGeolocationDescriptor
    );
  } else {
    delete navigator.geolocation;
  }
});

test('updates page title and description for the current route', () => {
  render(
    <MemoryRouter initialEntries={['/services']}>
      <Navbar />
    </MemoryRouter>
  );

  expect(document.title).toBe('Services | Madhukar Ganga');
  expect(document.querySelector('meta[name="description"]')).toHaveAttribute(
    'content',
    'Frontend development services including React architecture, accessibility, performance, and testing.'
  );
});

test('updates page title and description for the weather route', () => {
  render(
    <MemoryRouter initialEntries={['/weather']}>
      <Navbar />
    </MemoryRouter>
  );

  expect(document.title).toBe('Local Weather | Madhukar Ganga');
  expect(document.querySelector('meta[name="description"]')).toHaveAttribute(
    'content',
    'Live local conditions and a four-day forecast based on your browser location.'
  );
});

test('renders the flight details route and metadata', () => {
  render(
    <MemoryRouter initialEntries={['/flight-details']}>
      <Navbar />
    </MemoryRouter>
  );

  expect(screen.getByRole('heading', { name: 'Find your next flight' })).toBeInTheDocument();
  expect(document.title).toBe('Flight details | Madhukar Ganga');
});

test('renders the hotel search route and metadata', () => {
  render(
    <MemoryRouter initialEntries={['/hotels']}>
      <Navbar />
    </MemoryRouter>
  );

  expect(
    screen.getByRole('heading', { name: 'Find your next hotel' })
  ).toBeInTheDocument();
  expect(document.title).toBe('Hotel search | Madhukar Ganga');
});

test('shows a not-found page for unknown routes', () => {
  render(
    <MemoryRouter initialEntries={['/missing-page']}>
      <Navbar />
    </MemoryRouter>
  );

  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Return to About' })).toHaveAttribute(
    'href',
    '/about'
  );
});
