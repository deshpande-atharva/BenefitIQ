import { getServices } from '../../../server';

export const POST = (request: Request) => getServices().auth.signOut(request);
