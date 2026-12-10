import { Transform, TransformFnParams } from 'class-transformer';

export const TrimAndLowerCase = () => {
  return Transform(({ value }: TransformFnParams) => {
    if (typeof value !== 'string') {
      console.warn(`[TrimAndLowerCase] Expected a string, got ${typeof value}`);
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return
      return value;
    }

    return value.trim().toLowerCase();
  });
};

/** Apara espaços de strings; qualquer outro valor (incluindo `null`/`undefined`) segue intacto para o validador. */
export const Trim = () => {
  return Transform(({ value }: TransformFnParams) => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return typeof value === 'string' ? value.trim() : value;
  });
};
