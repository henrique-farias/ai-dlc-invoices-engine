import { App, Duration, Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, it } from 'vitest';
import { repoPath } from '../lambda-entries';
import { EngineFunction } from './engine-function';

const FIXTURE = repoPath('infra/lib/fixtures/hello-handler.ts');

function synth(extra: Partial<ConstructorParameters<typeof EngineFunction>[2]> = {}): Template {
  const app = new App();
  const stack = new Stack(app, 'TestStack', {
    env: { account: '123456789012', region: 'us-east-1' },
  });
  new EngineFunction(stack, 'Hello', { stage: 'dev', name: 'hello', entry: FIXTURE, ...extra });
  return Template.fromStack(stack);
}

describe('EngineFunction', () => {
  let template: Template;

  beforeAll(() => {
    template = synth({ environment: { FOO: 'bar' } });
  });

  it('uses nodejs22.x on arm64 with active tracing', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'card-invoice-engine-dev-hello',
      Runtime: 'nodejs22.x',
      Architectures: ['arm64'],
      TracingConfig: { Mode: 'Active' },
      MemorySize: 512,
      Timeout: 10,
    });
  });

  it('enables source maps and keeps the caller environment', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: { NODE_OPTIONS: '--enable-source-maps', FOO: 'bar' } },
    });
  });

  it('points the handler at the ESM bundle', () => {
    template.hasResourceProperties('AWS::Lambda::Function', { Handler: 'index.handler' });
  });

  it('creates its own log group with 7 days of retention, without the logRetention helper', () => {
    template.hasResourceProperties('AWS::Logs::LogGroup', {
      LogGroupName: '/aws/lambda/card-invoice-engine-dev-hello',
      RetentionInDays: 7,
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      LoggingConfig: { LogGroup: Match.anyValue() },
    });
    template.resourceCountIs('Custom::LogRetention', 0);
  });

  it('has one role per function, with only the X-Ray write permissions', () => {
    template.resourceCountIs('AWS::IAM::Role', 1);
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: [
          Match.objectLike({ Action: ['xray:PutTraceSegments', 'xray:PutTelemetryRecords'] }),
        ],
      },
    });
  });

  it('accepts memory and timeout overrides', () => {
    synth({ memorySize: 1024, timeout: Duration.seconds(30) }).hasResourceProperties(
      'AWS::Lambda::Function',
      { MemorySize: 1024, Timeout: 30 },
    );
  });
});
