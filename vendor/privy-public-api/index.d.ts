/** Types cités par @privy-io/server-auth (volontairement larges : OM ne s'en sert pas directement). */
export type ChainType = "ethereum" | "solana" | (string & {});
export type CustomMetadataType = Record<string, string | number | boolean>;
export type SmartWalletType = string;
export type PolicyActionType = string;
export type WalletImportSupportedChains = "ethereum" | "solana";
export type Prettify<T> = { [K in keyof T]: T[K] } & {};
export declare function normalizePhoneNumber(number: string): string | undefined;
