import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Hotels from './Hotels';
import {
  getHotelDetails,
  getRoomRates,
} from '../../../services/pilotHotelMcp';
import { searchHotels } from '../../../services/hotelbedsApi';

jest.mock('../../../services/pilotHotelMcp', () => ({
  getHotelDetails: jest.fn(),
  getRoomRates: jest.fn(),
}));

jest.mock('../../../services/hotelbedsApi', () => ({
  searchHotels: jest.fn(),
}));

describe('Hotels page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('filters the city dropdown by the selected country', () => {
    render(<Hotels />);

    const city = screen.getByLabelText('City');
    fireEvent.change(screen.getByLabelText('Country'), {
      target: { value: 'France' },
    });

    expect(city).toHaveValue('');
    expect(screen.getByLabelText('Currency')).toHaveValue('EUR');
    expect([...document.getElementById('hotel-city-options').options].map((option) => option.value)).toContain('Paris');
    expect([...document.getElementById('hotel-city-options').options].map((option) => option.value)).not.toContain('Tokyo');

    fireEvent.change(city, { target: { value: 'Paris' } });
    fireEvent.change(screen.getByLabelText('Country'), {
      target: { value: 'Japan' },
    });
    expect(city).toHaveValue('');
    expect(screen.getByLabelText('Currency')).toHaveValue('JPY');
    expect([...document.getElementById('hotel-city-options').options].map((option) => option.value)).toContain('Tokyo');
    expect([...document.getElementById('hotel-city-options').options].map((option) => option.value)).not.toContain('Paris');
  });

  test('shows the complete country list', () => {
    render(<Hotels />);

    expect(screen.getByRole('option', { name: 'Afghanistan' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Zimbabwe' })).toBeInTheDocument();
    expect(screen.getAllByRole('option').length).toBeGreaterThan(200);
  });

  test('sorts hotel prices from low to high', async () => {
    searchHotels.mockResolvedValueOnce({
      hotels: [
        { hotel_id: 'hotel-5', name: 'Expensive Hotel', nightly_price: 500 },
        { hotel_id: 'hotel-1', name: 'Affordable Hotel', nightly_price: 100 },
        { hotel_id: 'hotel-3', name: 'Mid-range Hotel', nightly_price: 300 },
      ],
      next_offset: null,
    });
    render(<Hotels />);

    fireEvent.change(screen.getByLabelText('City'), {
      target: { value: 'Paris' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search hotels' }));

    await screen.findByText('Expensive Hotel');
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings.slice(1).map((heading) => heading.textContent)).toEqual([
      'Affordable Hotel',
      'Mid-range Hotel',
      'Expensive Hotel',
    ]);
  });

  test('searches with destination and stay filters, loads offers, and pages results', async () => {
    searchHotels
      .mockResolvedValueOnce({
        hotels: [
          {
            hotel_id: 'hotel-1',
            name: 'Riverside Hotel',
            address: 'Paris, France',
            guest_rating: 9.1,
            nightly_price: 145,
            currency: 'USD',
            url: 'https://pilotplans.com/hotels/hotel-1',
          },
        ],
        next_offset: 10,
      })
      .mockResolvedValueOnce({
        hotels: [{ hotel_id: 'hotel-2', name: 'Second Hotel' }],
        next_offset: null,
      });
    getHotelDetails.mockResolvedValue({
      description: 'A riverside stay in the city.',
      amenities: ['Wi-Fi', 'Pool'],
      photos: [],
    });
    getRoomRates.mockResolvedValue({
      offers: [
        {
          room_name: 'Queen room',
          price: 155,
          currency: 'USD',
          board_type: 'breakfast_included',
          refundable: false,
        },
      ],
    });

    render(<Hotels />);

    fireEvent.change(screen.getByLabelText('City'), {
      target: { value: 'Paris' },
    });
    fireEvent.change(screen.getByLabelText('Country'), {
      target: { value: 'France' },
    });
    fireEvent.change(screen.getByLabelText('Area, address, or landmark'), {
      target: { value: 'Latin Quarter' },
    });
    fireEvent.change(screen.getByLabelText('Check-in'), {
      target: { value: '2027-01-10' },
    });
    fireEvent.change(screen.getByLabelText('Check-out'), {
      target: { value: '2027-01-13' },
    });
    fireEvent.change(screen.getByLabelText('Guests'), {
      target: { value: '3' },
    });
    fireEvent.change(screen.getByLabelText('Rooms'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search hotels' }));

    expect(await screen.findByText('Riverside Hotel')).toBeInTheDocument();
    expect(searchHotels.mock.calls[0][0]).toMatchObject({
      location: 'Latin Quarter, Paris, France',
      check_in: '2027-01-10',
      check_out: '2027-01-13',
      guests: 3,
      rooms: 2,
      offset: 0,
    });
    expect(
      screen.getByRole('link', { name: 'View deal' })
    ).toHaveAttribute('href', 'https://pilotplans.com/hotels/hotel-1');

    fireEvent.click(
      screen.getByRole('button', { name: 'Details and room offers' })
    );
    expect(
      await screen.findByText('A riverside stay in the city.')
    ).toBeInTheDocument();
    expect(await screen.findByText(/Breakfast Included/)).toBeInTheDocument();
    expect(screen.getByText('Non-refundable')).toBeInTheDocument();
    expect(getHotelDetails).toHaveBeenCalledWith(
      'hotel-1',
      expect.any(AbortSignal)
    );
    expect(getRoomRates.mock.calls[0][1]).toMatchObject({
      check_in: '2027-01-10',
      check_out: '2027-01-13',
      guests: 3,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Load more hotels' }));
    await waitFor(() => {
      expect(screen.getByText('Second Hotel')).toBeInTheDocument();
    });
    expect(searchHotels.mock.calls[1][0].offset).toBe(10);
  });

  test('shows an empty state when Pilot returns no hotels', async () => {
    searchHotels.mockResolvedValueOnce({ hotels: [], next_offset: null });
    render(<Hotels />);

    fireEvent.change(screen.getByLabelText('City'), {
      target: { value: 'Oslo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search hotels' }));

    expect(
      await screen.findByText('No hotels found. Try a nearby city or area.')
    ).toBeInTheDocument();
  });

  test('shows a service error instead of an empty-results state on failure', async () => {
    searchHotels.mockRejectedValueOnce(new Error('Pilot is unavailable.'));
    render(<Hotels />);

    fireEvent.change(screen.getByLabelText('City'), {
      target: { value: 'Oslo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search hotels' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pilot is unavailable.'
    );
    expect(
      screen.queryByText('No hotels found. Try a nearby city or area.')
    ).not.toBeInTheDocument();
  });
});
