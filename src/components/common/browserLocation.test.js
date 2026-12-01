import { getBrowserLocation } from './browserLocation';

describe('browserLocation', () => {
  let getCurrentPosition;

  beforeEach(() => {
    localStorage.removeItem('portfolio_theme_location');
    getCurrentPosition = jest.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
  });

  it('shares one browser location request and saves its coordinates', async () => {
    let resolveLocation;
    getCurrentPosition.mockImplementation((success) => {
      resolveLocation = success;
    });

    const firstRequest = getBrowserLocation();
    const secondRequest = getBrowserLocation();
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);

    resolveLocation({ coords: { latitude: 35.7, longitude: -78.8 } });
    await expect(Promise.all([firstRequest, secondRequest])).resolves.toEqual([
      { latitude: 35.7, longitude: -78.8 },
      { latitude: 35.7, longitude: -78.8 },
    ]);
    expect(JSON.parse(localStorage.getItem('portfolio_theme_location'))).toEqual(
      expect.objectContaining({ latitude: 35.7, longitude: -78.8 })
    );
  });
});
