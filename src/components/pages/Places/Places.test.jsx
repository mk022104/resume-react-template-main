import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Places from './Places';

const nearbyResults = [
  {
    xid: 'museum-one',
    name: 'City History Museum',
    rate: '3',
    kinds: 'interesting_places,museums',
    dist: 850,
    point: { lon: -78.8, lat: 35.7 },
  },
  {
    xid: 'park-one',
    name: 'Riverside Park',
    rate: '2',
    kinds: 'interesting_places,parks,natural',
    dist: 1200,
    point: { lon: -78.81, lat: 35.71 },
  },
  {
    xid: 'theater-one',
    name: 'Downtown Theater',
    rate: '2',
    kinds: 'interesting_places,theatres_and_entertainments',
    dist: 1400,
    point: { lon: -78.82, lat: 35.72 },
  },
  {
    xid: 'attraction-one',
    name: 'Historic River Walk',
    rate: '2',
    kinds: 'interesting_places,tourist_attraction',
    dist: 650,
    point: { lon: -78.79, lat: 35.69 },
  },
];

describe('Places', () => {
  let getCurrentPosition;
  let originalFetch;

  beforeEach(() => {
    getCurrentPosition = jest.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(nearbyResults),
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('uses browser coordinates to find nearby places and filters categories', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    render(<Places />);

    expect(await screen.findByText('City History Museum')).toBeInTheDocument();
    expect(screen.getByText('Riverside Park')).toBeInTheDocument();
    expect(screen.getByText('Downtown Theater')).toBeInTheDocument();
    expect(screen.getByText('Historic River Walk')).toBeInTheDocument();
    expect(screen.getByText('35.700°, -78.800° · Within 1 mile')).toBeInTheDocument();
    expect(screen.getByLabelText('Search radius')).toHaveValue('1');
    [1, 10, 15, 20, 30, 40, 50, 60, 100].forEach((miles) => {
      expect(
        screen.getByRole('option', {
          name: `${miles} ${miles === 1 ? 'mile' : 'miles'}`,
        })
      ).toBeInTheDocument();
    });
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/places',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          action: 'nearby',
          latitude: 35.7,
          longitude: -78.8,
          radiusMiles: 1,
        }),
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Attractions' }));
    expect(screen.getByText('Historic River Walk')).toBeInTheDocument();
    expect(screen.queryByText('City History Museum')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Museums' }));
    expect(screen.getByText('City History Museum')).toBeInTheDocument();
    expect(screen.queryByText('Riverside Park')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Theaters' }));
    expect(screen.getByText('Downtown Theater')).toBeInTheDocument();
    expect(screen.queryByText('City History Museum')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Parks' }));
    expect(screen.getByText('Riverside Park')).toBeInTheDocument();
    expect(screen.queryByText('Downtown Theater')).not.toBeInTheDocument();
  });

  it('refetches places when the search radius changes', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    render(<Places />);
    await screen.findByText('City History Museum');

    fireEvent.change(screen.getByLabelText('Search radius'), {
      target: { value: '100' },
    });

    expect(
      await screen.findByText('35.700°, -78.800° · Within 100 miles')
    ).toBeInTheDocument();
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      '/api/places',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          action: 'nearby',
          latitude: 35.7,
          longitude: -78.8,
          radiusMiles: 100,
        }),
      })
    );
  });

  it('loads descriptions and Wikipedia links when place details are opened', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(nearbyResults),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            wikipedia_extracts: { text: 'A museum about local history.' },
            wikipedia: 'https://en.wikipedia.org/wiki/Local_history',
            otm: 'https://opentripmap.com/en/card/N123',
          }),
      });

    render(<Places />);
    await screen.findByText('City History Museum');
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Details & description' })[0]
    );

    expect(
      await screen.findByText('A museum about local history.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Read on Wikipedia/ })).toHaveAttribute(
      'href',
      'https://en.wikipedia.org/wiki/Local_history'
    );
    expect(global.fetch.mock.calls[1][1].body).toContain('"action":"details"');
  });

  it('explains when the Places endpoint returns the app HTML instead of JSON', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    const json = jest.fn();
    global.fetch.mockResolvedValue({
      ok: true,
      headers: { get: () => 'text/html; charset=utf-8' },
      json,
    });

    render(<Places />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'run `npm run netlify:dev`'
    );
    expect(json).not.toHaveBeenCalled();
  });

  it('explains when location permission is denied', async () => {
    getCurrentPosition.mockImplementation((success, error) => error({ code: 1 }));
    render(<Places />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Allow location access in your browser settings'
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('searches with manually entered coordinates when browser location times out', async () => {
    getCurrentPosition.mockImplementation((success, error) => error({ code: 3 }));
    render(<Places />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter latitude and longitude below'
    );
    expect(global.fetch).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Latitude'), {
      target: { value: '35.7796' },
    });
    fireEvent.change(screen.getByLabelText('Longitude'), {
      target: { value: '-78.7811' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search coordinates' }));

    expect(await screen.findByText('City History Museum')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/places',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          action: 'nearby',
          latitude: 35.7796,
          longitude: -78.7811,
          radiusMiles: 1,
        }),
      })
    );
  });

  it('rejects invalid manually entered coordinates', async () => {
    getCurrentPosition.mockImplementation((success, error) => error({ code: 3 }));
    render(<Places />);

    await screen.findByRole('alert');
    fireEvent.change(screen.getByLabelText('Latitude'), {
      target: { value: '91' },
    });
    fireEvent.change(screen.getByLabelText('Longitude'), {
      target: { value: '-78.7811' },
    });
    fireEvent.submit(
      screen.getByRole('form', { name: 'Search nearby places by coordinates' })
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'Enter a latitude from -90 to 90'
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
