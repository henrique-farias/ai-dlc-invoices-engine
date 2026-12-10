import { describeCustomerRepositoryContract } from '../shared/testing/customer-repository-contract';
import { createInMemoryCustomerStore } from '../shared/testing';

// Contrato rodado contra o repositório em memória. O do Drizzle roda no teste de integração.
describeCustomerRepositoryContract('em memória', () => {
  const store = createInMemoryCustomerStore();
  return Promise.resolve({
    repository: { ...store.repository, ...store.reader },
    unitOfWork: store.unitOfWork,
  });
});
