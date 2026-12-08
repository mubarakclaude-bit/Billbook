/** Where a product's photo is served from. The version in the address lets the phone keep it. */
export const photoUrl = (id: number, v: number) => `/api/photo/${id}?v=${v}`;
