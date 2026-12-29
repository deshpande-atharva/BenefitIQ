import { getServices } from '../../../server';

export const GET = (request: Request) => getServices().auth.callback(request);
