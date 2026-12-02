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
        Promise.resolve([
          {
            id: 'rental-1',
            formattedAddress: '100 Main St, Raleigh, NC 27601',
            propertyType: 'Apartment',
            bedrooms: 2,
            bathrooms: 1,
            squareFootage: 900,
            price: 1800,
            status: 'Active',
            listedDate: '2026-01-10T00:00:00.000Z',
            daysOnMarket: 4,
            latitude: 35.7,
            longitude: -78.8,
          },
        ]),
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: originalGeolocation,
    });
  });

  it('searches apartment and condo listings using browser coordinates', async () => {
    render(<Rentals />);

    expect(await screen.findByText('100 Main St, Raleigh, NC 27601')).toBeInTheDocument();
    expect(screen.getByText('$1,800 / month')).toBeInTheDocument();
    expect(screen.getByText('2 bedrooms')).toBeInTheDocument();
    expect(screen.getByText('1 bath')).toBeInTheDocument();
    expect(screen.getByText('900 sq ft')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/rentals',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          latitude: 35.7,
          longitude: -78.8,
          radiusMiles: 10,
          propertyType: 'Apartment|Condo',
        }),
      })
    );
  });

  it('searches a selected property type and radius', async () => {
    render(<Rentals />);
    await screen.findByText('100 Main St, Raleigh, NC 27601');

    fireEvent.change(screen.getByLabelText('Property type'), {
      target: { value: 'Townhouse' },
    });
    fireEvent.change(screen.getByLabelText('Search radius'), {
      target: { value: '25' },
    });

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(3));
    expect(global.fetch).toHaveBeenLastCalledWith(
      '/api/rentals',
      expect.objectContaining({
        body: JSON.stringify({
          latitude: 35.7,
          longitude: -78.8,
          radiusMiles: 25,
          propertyType: 'Townhouse',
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

    expect(await screen.findByText('100 Main St, Raleigh, NC 27601')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenLastCalledWith(
      '/api/rentals',
      expect.objectContaining({
        body: JSON.stringify({
          latitude: 35.7,
          longitude: -78.8,
          radiusMiles: 10,
          propertyType: 'Apartment|Condo',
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

    expect(await screen.findByText('100 Main St, Raleigh, NC 27601')).toBeInTheDocument();
  });
});
