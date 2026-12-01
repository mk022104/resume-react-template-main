import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Weather from './Weather';

const forecast = {
  timezone: 'America/New_York',
  current: {
    time: '2026-11-24T14:00',
    temperature_2m: 52.4,
    relative_humidity_2m: 40,
    apparent_temperature: 42.4,
    precipitation: 0,
    weather_code: 0,
    wind_speed_10m: 13.5,
    uv_index: 3.2,
  },
  daily: {
    time: ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'],
    weather_code: [0, 61, 3, 2],
    temperature_2m_max: [58, 55, 60, 51],
    temperature_2m_min: [40, 39, 43, 39],
    precipitation_probability_max: [5, 80, 90, 10],
  },
  hourly: {
    time: [
      '2026-11-24T13:00',
      '2026-11-24T14:00',
      '2026-11-24T15:00',
      '2026-11-24T23:00',
      '2026-11-25T00:00',
      '2026-11-25T12:00',
      '2026-11-25T23:00',
      '2026-11-26T00:00',
    ],
    temperature_2m: [50, 52, 53, 40, 39, 50, 45, 43],
    precipitation_probability: [0, 0, 10, 20, 50, 60, 75, 0],
    weather_code: [0, 0, 2, 3, 61, 61, 63, 3],
    wind_speed_10m: [5, 7, 8, 9, 10, 11, 12, 4],
  },
};

const airQuality = {
  current: {
    us_aqi: 38,
    pm2_5: 6.4,
    pm10: 10.1,
  },
};

describe('Weather', () => {
  let getCurrentPosition;
  let originalFetch;

  beforeEach(() => {
    localStorage.removeItem('portfolio_theme_location');
    localStorage.removeItem('portfolio_weather_forecast');
    getCurrentPosition = jest.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    originalFetch = global.fetch;
    global.fetch = jest.fn((url) =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve(
            url.includes('air-quality-api') ? airQuality : forecast
          ),
      })
    );
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('uses browser coordinates to show real-time conditions and a four-day forecast', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    const { container } = render(<Weather />);

    expect(await screen.findAllByText('Clear sky')).toHaveLength(2);
    expect(
      JSON.parse(localStorage.getItem('portfolio_weather_forecast'))
    ).toEqual(
      expect.objectContaining({
        latitude: 35.7,
        longitude: -78.8,
        forecast: expect.objectContaining({
          current: expect.objectContaining({ weather_code: 0 }),
        }),
      })
    );
    expect(screen.getByText('35.700°, -78.800°')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '4-day forecast' })).toBeInTheDocument();
    expect(screen.getByText(/Feels like/)).toHaveTextContent('Feels like 42°');
    expect(screen.getByText('3.2 · Moderate')).toBeInTheDocument();
    expect(await screen.findByText('38 · Good')).toBeInTheDocument();
    expect(
      screen.getByText('US AQI · PM2.5 6.4 μg/m³ · PM10 10.1 μg/m³')
    ).toBeInTheDocument();
    expect(container.querySelector('.weather-temperature')).toHaveTextContent(
      '52°'
    );
    expect(screen.getByText('80% rain')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('latitude=35.7'),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(global.fetch.mock.calls[0][0]).toContain('forecast_days=4');
    expect(global.fetch.mock.calls[0][0]).toContain(
      'hourly=temperature_2m%2Cprecipitation_probability%2Cweather_code%2Cwind_speed_10m'
    );
    expect(global.fetch.mock.calls[0][0]).toContain('uv_index');
    expect(
      global.fetch.mock.calls[1][0]
    ).toContain('air-quality-api.open-meteo.com');

    const celsiusButton = screen.getByRole('button', { name: 'Celsius' });
    fireEvent.click(celsiusButton);
    expect(celsiusButton).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.weather-temperature')).toHaveTextContent(
      '11°'
    );
    expect(container.querySelectorAll('.weather-day-temperatures')[0]).toHaveTextContent(
      '14°4°'
    );

    const fahrenheitButton = screen.getByRole('button', { name: 'Fahrenheit' });
    fireEvent.click(fahrenheitButton);
    expect(fahrenheitButton).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.weather-temperature')).toHaveTextContent(
      '52°'
    );
  });

  it('reuses saved browser coordinates without requesting location again', async () => {
    localStorage.setItem(
      'portfolio_theme_location',
      JSON.stringify({ latitude: 35.7, longitude: -78.8 })
    );
    render(<Weather />);

    expect(await screen.findAllByText('Clear sky')).toHaveLength(2);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(global.fetch.mock.calls[0][0]).toContain('latitude=35.7');
    expect(global.fetch.mock.calls[0][0]).toContain('longitude=-78.8');
  });

  it('retries an overloaded weather service and loads the forecast when it recovers', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    let forecastAttempts = 0;
    global.fetch.mockImplementation((url) => {
      if (url.includes('air-quality-api')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(airQuality),
        });
      }
      forecastAttempts += 1;
      return Promise.resolve(
        forecastAttempts === 1
          ? { ok: false, status: 503 }
          : {
              ok: true,
              json: () => Promise.resolve(forecast),
            }
      );
    });
    render(<Weather />);

    expect(await screen.findAllByText('Clear sky')).toHaveLength(2);
    expect(forecastAttempts).toBe(2);
  });

  it('keeps the forecast visible when air quality data is unavailable', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    global.fetch.mockImplementation((url) =>
      Promise.resolve(
        url.includes('air-quality-api')
          ? { ok: false, status: 503 }
          : {
              ok: true,
              json: () => Promise.resolve(forecast),
            }
      )
    );
    render(<Weather />);

    expect(await screen.findAllByText('Clear sky')).toHaveLength(2);
    expect(
      await screen.findByText('Air quality data is currently unavailable.')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '4-day forecast' })
    ).toBeInTheDocument();
  });

  it('shows a temporary-unavailable message when the weather service stays overloaded', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    global.fetch.mockResolvedValue({ ok: false, status: 503 });
    render(<Weather />);

    expect(
      await screen.findByRole(
        'alert',
        {},
        { timeout: 5000 }
      )
    ).toHaveTextContent('The weather service is temporarily overloaded');
    expect(global.fetch).toHaveBeenCalledTimes(4);
  });

  it('shows the saved forecast for the same coordinates when Open-Meteo stays unavailable', async () => {
    localStorage.setItem(
      'portfolio_theme_location',
      JSON.stringify({ latitude: 35.7, longitude: -78.8 })
    );
    localStorage.setItem(
      'portfolio_weather_forecast',
      JSON.stringify({
        latitude: 35.7,
        longitude: -78.8,
        updatedAt: new Date('2026-12-01T10:00:00Z').getTime(),
        forecast,
      })
    );
    global.fetch.mockResolvedValue({ ok: false, status: 503 });
    render(<Weather />);

    expect(await screen.findAllByText('Clear sky')).toHaveLength(2);
    expect(
      await screen.findByText(/Showing the forecast last updated/, {}, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(screen.getByText('35.700°, -78.800°')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(4);
  });

  it('explains denied location permission and retries on request', async () => {
    getCurrentPosition.mockImplementation((success, error) =>
      error({ code: 1 })
    );
    render(<Weather />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Allow location access in your browser settings'
    );

    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findAllByText('Clear sky')).toHaveLength(2);
  });

  it('refreshes forecast data on demand without requesting location again', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    render(<Weather />);

    expect(await screen.findAllByText('Clear sky')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh weather' }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(4);
    });
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it('automatically refreshes forecast data every 15 minutes', async () => {
    jest.useFakeTimers();
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    render(<Weather />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(await screen.findAllByText('Clear sky')).toHaveLength(2);
    act(() => jest.advanceTimersByTime(15 * 60 * 1000));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(4);
    });
    jest.useRealTimers();
  });

  it('shows hourly conditions from the current hour through midnight and for selected future days', async () => {
    getCurrentPosition.mockImplementation((success) =>
      success({ coords: { latitude: 35.7, longitude: -78.8 } })
    );
    const { container } = render(<Weather />);

    expect(await screen.findAllByText('Clear sky')).toHaveLength(2);
    fireEvent.click(
      screen.getByRole('button', { name: 'Show hourly forecast for Today' })
    );

    expect(
      screen.getByRole('heading', { name: 'Hourly forecast · Today' })
    ).toBeInTheDocument();
    expect(
      Array.from(container.querySelectorAll('.weather-hour time')).map((time) =>
        time.textContent
      )
    ).toEqual(['2 PM', '3 PM', '11 PM']);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Show hourly forecast for Wednesday, November 25',
      })
    );

    expect(
      screen.getByRole('heading', {
        name: 'Hourly forecast · Wednesday, November 25',
      })
    ).toBeInTheDocument();
    expect(
      Array.from(container.querySelectorAll('.weather-hour time')).map((time) =>
        time.textContent
      )
    ).toEqual(['12 AM', '12 PM', '11 PM']);
  });
});
