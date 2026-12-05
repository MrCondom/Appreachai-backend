export interface CreditProduct {
  productId: string;
  creditType: 'AI' | 'ADVERTISING';
  credits: number;
}

export const CREDIT_PRODUCTS: CreditProduct[] = [
  {
    productId: 'ai_credits_10',
    creditType: 'AI',
    credits: 10,
  },
  {
    productId: 'ai_credits_50',
    creditType: 'AI',
    credits: 50,
  },
  {
    productId: 'ai_credits_100',
    creditType: 'AI',
    credits: 100,
  },
  {
    productId: 'ad_credits_10',
    creditType: 'ADVERTISING',
    credits: 10,
  },
  {
    productId: 'ad_credits_50',
    creditType: 'ADVERTISING',
    credits: 50,
  },
  {
    productId: 'ad_credits_100',
    creditType: 'ADVERTISING',
    credits: 100,
  },
];

export function getCreditProduct(productId: string) {
  return CREDIT_PRODUCTS.find(
    (product) => product.productId === productId,
  );
}