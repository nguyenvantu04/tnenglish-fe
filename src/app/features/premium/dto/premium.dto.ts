export type PremiumPackageType = 'ONE_MONTH' | 'THREE_MONTHS' | 'ONE_YEAR';

export interface PremiumRegisterRequest {
  packageType: PremiumPackageType;
  catalogVersion?: string;
}

export interface PremiumPaymentResponse {
  paymentId: string;
  txnRef: string;
  packageType: PremiumPackageType;
  amountVnd: number;
  currency: string;
  paymentUrl: string;
  expiresAt: string;
}

export interface PremiumPaymentReturnResponse {
  txnRef: string | null;
  orderCode: number | null;
  verified: boolean;
  paymentSuccess: boolean;
  providerCode: string | null;
  providerStatus: string | null;
  paymentStatus: string | null;
  message: string;
}
