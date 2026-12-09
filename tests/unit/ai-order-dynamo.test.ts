import { describe, expect, it } from 'vitest';
import { classifyTransactionCancellation } from '../../src/server/repository/dynamo-ai-session.repository';

describe('DynamoDB TransactWriteItems の CancellationReasons 判定', () => {
  it('B-12 EVENT/GLOBAL/USERの順序を正しく判定する', () => {
    expect(
      classifyTransactionCancellation([
        { Code: 'ConditionalCheckFailed' },
        { Code: 'None' },
        { Code: 'None' },
      ]),
    ).toBe('DUPLICATE');
    expect(
      classifyTransactionCancellation([
        { Code: 'None' },
        { Code: 'ConditionalCheckFailed' },
        { Code: 'None' },
      ]),
    ).toBe('GLOBAL');
    expect(
      classifyTransactionCancellation([
        { Code: 'None' },
        { Code: 'None' },
        { Code: 'ConditionalCheckFailed' },
      ]),
    ).toBe('USER');
  });

  it('条件不一致が無い場合はnull', () => {
    expect(classifyTransactionCancellation(undefined)).toBeNull();
    expect(
      classifyTransactionCancellation([{ Code: 'None' }, { Code: 'None' }, { Code: 'None' }]),
    ).toBeNull();
  });
});
