import { z } from "zod";

export const invoiceSchema = z.strictObject({
  sourceCurrency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  lineItems: z
    .array(
      z.strictObject({
        description: z.string().regex(/\S/),
        amount: z.number(),
      }),
    )
    .min(1),
  total: z.number(),
});

export type Invoice = z.infer<typeof invoiceSchema>;
