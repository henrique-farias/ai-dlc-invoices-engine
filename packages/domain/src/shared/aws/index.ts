// A fábrica do CloudFormation (`cloudformation-client.ts`) não é exportada aqui: só o comando
// `db:migrate` a usa, e o pacote do SDK é dependência de desenvolvimento.
export * from './runtime';
export * from './rds-data-client';
