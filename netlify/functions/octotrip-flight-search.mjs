import handleSerpApiFlightSearch from './_shared/serpApiFlightSearchHandler.cjs';

const handler = async (req) => {
  let body;
  try {
    body = await req.json();
  } catch (error) {
    return Response.json(
      { error: 'Request body must be valid JSON.' },
      { status: 400 }
    );
  }

  const result = await handleSerpApiFlightSearch({ method: req.method, body });
  return Response.json(result.body, { status: result.status });
};

export default handler;

export const config = {
  path: '/api/flight-search',
  method: ['POST'],
};
