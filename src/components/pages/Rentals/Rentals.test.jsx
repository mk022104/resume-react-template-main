import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Rentals from './Rentals';

describe('Rentals', () => {
  let originalFetch;
  let originalGeolocation;

  beforeEach(() => {
    localStorage.removeItem('portfolio_theme_location');
    originalFetch = global.fetch;
    originalGeolocation = navigator.geolocation;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: jest.fn((success) =>
          success({ coords: { latitude: 35.7, longitude: -78.8 } })
        ),
      },
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          source: 'zillow-rentals',
          location: '27601',
          countryCode: 'US',
          creditsRemaining: 230,
          listings: [
            {
              id: 'rental-1',
              source: 'zillow-rentals',
              url: 'https://rentals.example.com/listing/1',
              title: 'Downtown Raleigh apartment',
              address: '100 Main St, Raleigh, NC 27601',
              city: 'Raleigh',
              region: 'NC',
              propertyType: 'Apartment',
              bedrooms: 2,
              bathrooms: 1,
              area: 900,
              areaUnit: 'sqft',
              price: 1800,
              currency: 'USD',
              pricePeriod: 'month',
              listedDate: '2026-01-10T00:00:00.000Z',
              latitude: 35.7,
              longitude: -78.8,
            },
          ],
        }),
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: originalGeolocation,
    });
  });

  it('searches ListingRail with browser coordinates and displays rental details', async () => {
    render(<Rentals />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    expect(
      await screen.findByRole('heading', {
        name: 'Downtown Raleigh apartment',
      })
    ).toBeInTheDocument();
    expect(screen.getByText('$1,800 / month')).toBeInTheDocument();
    expect(screen.getByText('2 bedrooms')).toBeInTheDocument();
    expect(screen.getByText('1 bath')).toBeInTheDocument();
    expect(screen.getByText('900 sqft')).toBeInTheDocument();
    expect(screen.getByText('Listings near you').parentElement).toHaveTextContent(
      '27601'
    );
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/rentals',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          latitude: 35.7,
          longitude: -78.8,
          source: 'zillow-rentals',
        }),
      })
    );
    expect(
      screen.getByRole('link', { name: 'View listing' })
    ).toHaveAttribute('href', 'https://rentals.example.com/listing/1');
  });

  it('searches a different rental portal only after submitting the new source', async () => {
    render(<Rentals />);
    await screen.findByRole('heading', {
      name: 'Downtown Raleigh apartment',
    });

    fireEvent.change(screen.getByLabelText('Rental portal'), {
      target: { value: 'apartments-com' },
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Search rentals' }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
    expect(global.fetch).toHaveBeenLastCalledWith(
      '/api/rentals',
      expect.objectContaining({
        body: JSON.stringify({
          latitude: 35.7,
          longitude: -78.8,
          source: 'apartments-com',
        }),
      })
    );
  });

  it('filters returned listings by distance and excludes listings without coordinates', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          location: '27601',
          listings: [
            {
              id: 'nearby',
              title: 'Nearby apartment',
              latitude: 35.7,
              longitude: -78.8,
              bedrooms: null,
              bathrooms: null,
              area: null,
            },
            {
              id: 'far-away',
              title: 'Far-away apartment',
              latitude: 36.1,
              longitude: -78.8,
              bedrooms: null,
              bathrooms: null,
              area: null,
            },
            {
              id: 'no-coordinates',
              title: 'Unlocated apartment',
              latitude: null,
              longitude: null,
              bedrooms: null,
              bathrooms: null,
              area: null,
            },
          ],
        }),
    });

    render(<Rentals />);
    expect(await screen.findByRole('heading', { name: 'Nearby apartment' }))
      .toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Far-away apartment' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Unlocated apartment' })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Radius filter'), {
      target: { value: '5' },
    });

    expect(
      screen.getByRole('heading', { name: 'Nearby apartment' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Far-away apartment' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Unlocated apartment' })
    ).not.toBeInTheDocument();
    expect(screen.getByText('0.0 mi from search point')).toBeInTheDocument();
    expect(screen.getByText(/1 listing within 5 mi/)).toBeInTheDocument();
  });

  it('filters and sorts rent using monthly-equivalent prices', async () => {
    const makeListing = (id, title, price, pricePeriod) => ({
      id,
      title,
      price,
      pricePeriod,
      currency: 'USD',
      bedrooms: null,
      bathrooms: null,
      area: null,
    });
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          location: '27601',
          listings: [
            makeListing('monthly', 'Monthly apartment', 1800, 'month'),
            makeListing('weekly', 'Weekly apartment', 1200, 'week'),
            makeListing('yearly', 'Yearly apartment', 24000, 'year'),
            makeListing('unknown', 'Unspecified apartment', 1900, ''),
          ],
        }),
    });

    render(<Rentals />);
    expect(
      await screen.findByRole('heading', { name: 'Monthly apartment' })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Minimum monthly rent (USD)'), {
      target: { value: '1900' },
    });
    fireEvent.change(screen.getByLabelText('Maximum monthly rent (USD)'), {
      target: { value: '2100' },
    });

    expect(
      screen.getByRole('heading', { name: 'Yearly apartment' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Monthly apartment' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Weekly apartment' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Unspecified apartment' })
    ).not.toBeInTheDocument();
    expect(screen.getByText('≈ $2,000 / month')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Minimum monthly rent (USD)'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText('Maximum monthly rent (USD)'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText('Sort by monthly rent'), {
      target: { value: 'lowest' },
    });

    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    ).toEqual([
      'Monthly apartment',
      'Yearly apartment',
      'Weekly apartment',
      'Unspecified apartment',
    ]);

    fireEvent.change(screen.getByLabelText('Sort by monthly rent'), {
      target: { value: 'highest' },
    });
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    ).toEqual([
      'Weekly apartment',
      'Yearly apartment',
      'Monthly apartment',
      'Unspecified apartment',
    ]);
  });

  it('disables rent comparisons when returned listings use different currencies', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          location: '27601',
          listings: [
            {
              id: 'usd-listing',
              title: 'USD apartment',
              price: 1800,
              pricePeriod: 'month',
              currency: 'USD',
              bedrooms: null,
              bathrooms: null,
              area: null,
            },
            {
              id: 'eur-listing',
              title: 'EUR apartment',
              price: 1500,
              pricePeriod: 'month',
              currency: 'EUR',
              bedrooms: null,
              bathrooms: null,
              area: null,
            },
          ],
        }),
    });

    render(<Rentals />);
    expect(
      await screen.findByRole('heading', { name: 'USD apartment' })
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText('Minimum monthly rent (USD)')
    ).toBeDisabled();
    expect(
      screen.getByLabelText('Maximum monthly rent (USD)')
    ).toBeDisabled();
    expect(screen.getByLabelText('Sort by monthly rent')).toBeDisabled();
    expect(
      screen.getByText(/disabled because these results use multiple currencies/)
    ).toBeInTheDocument();
  });

  it('supports manual coordinates when browser location is denied', async () => {
    navigator.geolocation.getCurrentPosition.mockImplementation((success, error) =>
      error({ code: 1 })
    );
    render(<Rentals />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Location access is blocked'
    );
    fireEvent.change(screen.getByLabelText('Latitude'), {
      target: { value: '35.7' },
    });
    fireEvent.change(screen.getByLabelText('Longitude'), {
      target: { value: '-78.8' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search coordinates' }));

    expect(
      await screen.findByRole('heading', { name: 'Downtown Raleigh apartment' })
    ).toBeInTheDocument();
    expect(global.fetch).toHaveBeenLastCalledWith(
      '/api/rentals',
      expect.objectContaining({
        body: JSON.stringify({
          latitude: 35.7,
          longitude: -78.8,
          source: 'zillow-rentals',
        }),
      })
    );
  });

  it('retries browser location after location permission is updated', async () => {
    const getCurrentPosition = navigator.geolocation.getCurrentPosition;
    getCurrentPosition
      .mockImplementationOnce((success, error) => error({ code: 1 }))
      .mockImplementationOnce((success) =>
        success({ coords: { latitude: 35.7, longitude: -78.8 } })
      );
    render(<Rentals />);

    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { name: 'Downtown Raleigh apartment' })
    ).toBeInTheDocument();
  });
});
