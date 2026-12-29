/** Stops the server at startup when its configuration is wrong. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { getServices } = await import('./server');
  getServices();
}
