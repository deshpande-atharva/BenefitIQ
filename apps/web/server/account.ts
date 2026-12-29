import {
  OwnRecordDocument,
  ViewerDocument,
  type OwnRecordQuery,
} from '../graphql/generated/graphql';
import type { Api } from './api';

export type OwnRecord = OwnRecordQuery['me'];

export async function loadAccount(api: Api, accessToken: string) {
  const { viewer } = await api(accessToken, ViewerDocument, {});
  if (viewer.role !== 'EMPLOYEE') return { viewer, own: null };
  const { me } = await api(accessToken, OwnRecordDocument, {});
  return { viewer, own: me };
}
