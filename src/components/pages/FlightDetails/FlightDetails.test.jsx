import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import FlightDetails from './FlightDetails';

describe('FlightDetails', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('searches OctoTrip with selected airports, dates, and passenger count', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          results: [
            {
              airline: 'Example Airways',
              flight_numbers: ['EA123'],
              is_direct: true,
              stops: 0,
              total_duration_minutes: 125,
              outbound: {
                departure: 'RDU',
                arrival: 'JFK',
                departure_date: '2099-01-10',
                departure_time: '09:00',
                arrival_time: '11:05',
                duration_minutes: 125,
                legs: [{ flight_number: 'EA123' }],
              },
              return: null,
              price: 250,
              currency: 'USD',
              booking_url: 'https://booking.example/flight',
            },
          ],
          total: 1,
          total_available: 1,
          origin_resolved: { iata: 'RDU', city: 'Raleigh' },
          destination_resolved: { iata: 'JFK', city: 'New York' },
          validity: 'Results are valid for approximately 15 minutes.',
        }),
    });

    const { container } = render(<FlightDetails />);
    const originInput = screen.getByLabelText('From');
    fireEvent.focus(originInput);
    fireEvent.change(originInput, { target: { value: 'Raleigh' } });
    await waitFor(() =>
      expect(
        container.querySelector(
          '#flight-origin-airports option[value="Raleigh Durham International Airport (RDU)"]'
        )
      ).toBeInTheDocument()
    );
    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: 'Raleigh-Durham International Airport (RDU)' },
    });
    fireEvent.change(screen.getByLabelText('To'), {
      target: { value: 'John F. Kennedy International Airport (JFK)' },
    });
    fireEvent.change(screen.getByLabelText('Departure date'), {
      target: { value: '2099-01-10' },
    });
    fireEvent.change(screen.getByLabelText('Return date'), {
      target: { value: '2099-01-15' },
    });
    fireEvent.change(screen.getByLabelText('Passengers'), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByLabelText('Maximum stops'), {
      target: { value: 'one-stop' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));

    expect(await screen.findByText('Example Airways')).toBeInTheDocument();
    expect(screen.getByText('$250.00')).toBeInTheDocument();
    expect(screen.getAllByText(/Not specified in the flight data/)).toHaveLength(2);
    expect(screen.getAllByText('2h 5m')).toHaveLength(2);
    expect(
      container.querySelector('.flight-booking-link')
    ).toHaveAttribute('href', 'https://booking.example/flight');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/flight-search',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: 'Raleigh-Durham International Airport (RDU)',
          destination: 'John F. Kennedy International Airport (JFK)',
          departureDate: '2099-01-10',
          returnDate: '2099-01-15',
          passengers: 2,
          stops: 'one-stop',
          tripType: 'round-trip',
        }),
      })
    );
  });

  it('searches the worldwide airport list, including smaller airports', async () => {
    const { container } = render(<FlightDetails />);
    const originInput = screen.getByLabelText('From');
    fireEvent.focus(originInput);
    fireEvent.change(originInput, { target: { value: 'Utirik' } });

    await waitFor(() =>
      expect(
        container.querySelector(
          '#flight-origin-airports option[value="Utirik Airport (UTK)"]'
        )
      ).toBeInTheDocument()
    );
  });

  it('displays the route, stopover, meals, and aircraft details', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          results: [
            {
              airline: 'Example Airways',
              airline_logo: 'https://www.gstatic.com/flights/airline_logos/70px/EA.png',
              flight_numbers: ['EA100', 'EA200'],
              is_direct: false,
              stops: 1,
              total_duration_minutes: 300,
              outbound: {
                departure: 'RDU',
                departure_name: 'Raleigh-Durham International Airport',
                arrival: 'JFK',
                arrival_name: 'John F. Kennedy International Airport',
                departure_date: '2099-01-10',
                departure_time: '08:00',
                arrival_date: '2099-01-10',
                arrival_time: '12:00',
                duration_minutes: 300,
                legs: [
                  {
                    airline: 'Example Airways',
                    flight_number: 'EA100',
                    airplane: 'Airbus A320',
                    travel_class: 'Economy',
                    details: ['Meal provided'],
                  },
                ],
                layovers: [
                  {
                    airport: 'Charlotte Douglas International Airport',
                    code: 'CLT',
                    duration_minutes: 90,
                    overnight: false,
                  },
                ],
              },
              meal_information: ['Meal provided'],
              baggage: 'Checked baggage for a fee',
              other_details: ['Meal provided', 'Checked baggage for a fee'],
              carbon_emissions: { this_flight: 450000 },
              currency: 'USD',
              price: 250,
            },
          ],
        }),
    });

    render(<FlightDetails />);
    fireEvent.change(screen.getByLabelText('From'), { target: { value: 'RDU' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: 'JFK' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));

    expect(await screen.findByText(/Airbus A320/)).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Example Airways logo' })
    ).toHaveAttribute('src', 'https://www.gstatic.com/flights/airline_logos/70px/EA.png');
    expect(screen.getByText(/Stop at Charlotte Douglas International Airport/)).toBeInTheDocument();
    expect(screen.getByText('Food and drinks:')).toBeInTheDocument();
    expect(screen.getByText(/Checked baggage for a fee/)).toBeInTheDocument();
    expect(screen.getByText(/450 kg CO₂/)).toBeInTheDocument();
  });

  it('hides the return date and omits it from a one-way search', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [], total_available: 0 }),
    });

    render(<FlightDetails />);
    fireEvent.click(screen.getByLabelText('One way'));
    expect(screen.queryByLabelText('Return date')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: 'RDU' },
    });
    fireEvent.change(screen.getByLabelText('To'), {
      target: { value: 'JFK' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const sentSearch = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(sentSearch.tripType).toBe('one-way');
    expect(sentSearch.stops).toBe('any');
    expect(sentSearch).not.toHaveProperty('returnDate');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'No flights were found for those dates.'
    );
  });

  it('offers airport choices when OctoTrip reports an ambiguous airport', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          error: 'disambiguation_needed',
          message: 'Choose an airport.',
          airports: [
            {
              iata: 'JFK',
              name: 'John F. Kennedy International Airport',
              city: 'New York',
            },
          ],
        }),
    });

    render(<FlightDetails />);
    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: 'RDU' },
    });
    fireEvent.change(screen.getByLabelText('To'), {
      target: { value: 'JFK' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));

    expect(await screen.findByRole('heading', { name: 'Choose a matching airport' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use for From' }));
    expect(screen.getByLabelText('From')).toHaveValue(
      'John F. Kennedy International Airport (JFK)'
    );
  });
});
