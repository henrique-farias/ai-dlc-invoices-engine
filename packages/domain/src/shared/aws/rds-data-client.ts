import { RDSDataClient } from '@aws-sdk/client-rds-data';
import { AWS_CLIENT_RETRY, instrumentAwsClient } from './runtime';

/** Único ponto de criação do cliente da RDS Data API (padrão P2). */
export function createRdsDataClient(): RDSDataClient {
  return instrumentAwsClient(new RDSDataClient({ ...AWS_CLIENT_RETRY }));
}
