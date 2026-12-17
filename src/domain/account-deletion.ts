import { z } from "zod";

export const DELETION_CODE_MINUTES = 10;

export const deletionRequest = z
  .object({
    locale: z.enum(["fr", "en"]),
  })
  .strict();

export const deletionConfirmation = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{22}$/),
    confirm: z.literal(true),
  })
  .strict();
