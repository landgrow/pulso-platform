import { z } from "zod";

export const markReadySchema = z.object({
  periodId: z.string().guid("ID de período inválido"),
});
