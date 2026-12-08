import { cookies } from "next/headers";

/** Per-device switches in More. Each is on unless its cookie says "off". */
export const QTY_COOKIE = "curtaindesk_qty";

/** Whether estimates show the quantity and price under each item (for example 56.5 Rft × ₹740). */
export async function qtyOn(): Promise<boolean> {
  return (await cookies()).get(QTY_COOKIE)?.value !== "off";
}
