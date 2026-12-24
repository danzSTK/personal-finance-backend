import { createValidationException } from '@/common/validation';
import { ConfirmTransactionDto } from '@/modules/transactions/presentation/dto/confirm-transaction.dto';
import { UpdateTransactionDto } from '@/modules/transactions/presentation/dto/update-transaction.dto';
import { BadRequestException, ValidationPipe } from '@nestjs/common';

describe.each([
  ['UpdateTransactionDto', UpdateTransactionDto],
  ['ConfirmTransactionDto', ConfirmTransactionDto],
])('%s', (_name, metatype) => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: {
      enableImplicitConversion: true,
    },
    exceptionFactory: createValidationException,
  });

  const validate = (payload: Record<string, unknown>) => pipe.transform(payload, { type: 'body', metatype });

  it('accepts the editable fields', async () => {
    await expect(
      validate({
        accountId: 'a6e1a79f-6fbd-441d-93b7-458de6cf1f35',
        categoryId: '4d8d1ac9-6ce7-4d51-8899-6e9dfd430952',
        amountCents: 1990,
        date: '2026-06-23',
        description: 'Mercado',
      }),
    ).resolves.toMatchObject({ amountCents: 1990, description: 'Mercado' });
  });

  it.each(['INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT', 'INVALID'])(
    'rejects type %s because the type is immutable after creation',
    async type => {
      await expect(validate({ type, amountCents: 1990 })).rejects.toBeInstanceOf(BadRequestException);
    },
  );
});
