const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;

/** Clients treat an id as opaque. It names a type and a record and grants nothing by itself. */
export const encodeId = (type: string, id: string): string =>
  Buffer.from(`${type}:${id}`).toString('base64url');

/** Null for anything `encodeId` did not make for the type. The caller reports it as not found. */
export function decodeId(type: string, opaque: string): string | null {
  const text = Buffer.from(opaque, 'base64url').toString();
  const id = text.slice(type.length + 1);
  return uuid.test(id) && encodeId(type, id) === opaque ? id : null;
}
