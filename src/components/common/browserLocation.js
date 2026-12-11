import { THEME_LOCATION_KEY } from '../../constants';

let pendingLocationRequest = null;

const isValidLocation = (location) =>
  Number.isFinite(location?.latitude) &&
  Number.isFinite(location?.longitude) &&
  location.latitude >= -90 &&
  location.latitude <= 90 &&
  location.longitude >= -180 &&
  location.longitude <= 180;

export const getStoredLocation = () => {
  try {
    const location = JSON.parse(localStorage.getItem(THEME_LOCATION_KEY));
    if (isValidLocation(location)) {
      return {
        latitude: location.latitude,
        longitude: location.longitude,
      };
    }
  } catch {
    return null;
  }
  return null;
};

const storeLocation = (location) => {
  try {
    localStorage.setItem(
      THEME_LOCATION_KEY,
      JSON.stringify({ ...location, updatedAt: Date.now() })
    );
  } catch {
    // Location remains available for the current page if storage is unavailable.
  }
};

export const getBrowserLocation = (options = {}) => {
  const { forceRefresh = false, ...geolocationOptions } = options;
  const storedLocation = getStoredLocation();
  if (storedLocation && !forceRefresh) return Promise.resolve(storedLocation);

  if (!navigator.geolocation) {
    return Promise.reject(new Error('Browser location is unavailable.'));
  }

  if (!pendingLocationRequest) {
    pendingLocationRequest = new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          const location = {
            latitude: coords.latitude,
            longitude: coords.longitude,
          };
          if (!isValidLocation(location)) {
            reject(new Error('Browser returned invalid coordinates.'));
            return;
          }
          storeLocation(location);
          resolve(location);
        },
        reject,
        geolocationOptions
      );
    }).then(
      (location) => {
        pendingLocationRequest = null;
        return location;
      },
      (error) => {
        pendingLocationRequest = null;
        throw error;
      }
    );
  }

  return pendingLocationRequest;
};
