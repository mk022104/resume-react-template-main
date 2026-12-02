import handleRentalsRequest from './_shared/rentalsHandler.cjs';

export default async (req) => {
  let body;
  try {
    body = await req.json();
  } catch (error) {
    return Response.json(
      { error: 'Request body must be valid JSON.' },
      { status: 400 }
    );
  }

  const result = await handleRentalsRequest({ method: req.method, body });
  return Response.json(result.body, { status: result.status });
};

export const config = {
  path: '/api/rentals',
  method: ['POST'],
};
