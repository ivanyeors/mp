export type PricedLine = {
  msrp: number;
  quantity: number;
};

export type PriceResultInput = {
  goods: number;
  services?: number;
  shipping?: number;
  tax?: number;
  lineDiscounts?: number;
  discount?: number;
};

export type PriceResultOutput = {
  goods: number;
  services: number;
  subtotal: number;
  lineDiscounts: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
};

export function priceResult(input: PriceResultInput): PriceResultOutput {
  const services = input.services ?? 0;
  const shipping = input.shipping ?? 0;
  const tax = input.tax ?? 0;
  const goods = Math.max(0, input.goods);
  const lineDiscounts = Math.min(Math.max(0, input.lineDiscounts ?? 0), goods);
  const discount = Math.min(Math.max(0, input.discount ?? 0), goods - lineDiscounts);
  const subtotal = input.goods + services;
  return {
    goods: input.goods,
    services,
    subtotal,
    lineDiscounts,
    discount,
    shipping,
    tax,
    total: subtotal - lineDiscounts - discount + shipping + tax,
  };
}
