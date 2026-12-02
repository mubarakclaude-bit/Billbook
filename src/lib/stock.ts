import { all } from "./db";

export type StockItem = { id: number; name: string; unit: string; last_price: number; on_hand: number };

/** Everything in stock with the amount in hand, which is the sum of each item's moves. */
export function stockList() {
  return all<StockItem>(
    `SELECT s.id, s.name, s.unit, s.last_price,
            ROUND(COALESCE((SELECT SUM(qty) FROM stock_moves WHERE stock_id = s.id), 0), 3) AS on_hand
     FROM stock s ORDER BY s.name`,
  );
}
