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
