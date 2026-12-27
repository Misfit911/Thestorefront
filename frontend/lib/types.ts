import type { DeliveryEstimateConfig, DeliveryZone } from "@/lib/delivery-estimate";
import type { DeliveryPriceBreakdown, PackagingPreset, ShippingDimensions } from "@/lib/delivery-pricing";
import type { MtaaniPoint, ShopDeliveryProviderConfig } from "@/lib/delivery-providers";
import type { BookingMeta, ServiceMeta } from "@/lib/services";
import type { SocialCaptions } from "@/lib/social-captions";

export type Department = string;

export const GENDERS = ["men", "women", "unisex"] as const;
export type Gender = (typeof GENDERS)[number];

export type PriceBand = "under-5000" | "5000-10000" | "10000-20000" | "over-20000";
export type KidsChoice = "kids" | "adult";

export type StoreSettings = {
  companyName: string;
  logo: string;
  description: string;
  socialUrl: string;
  facebookPageLink: string;
  announcement: string;
  pickupAddress: string;
  deliveryFeeCents: number;
  freeDeliveryThresholdCents: number;
  slug: string;
  subscriptionStatus: string;
  adminAccessEnabled: boolean;
  phone: string;
  email: string;
  location: string;
  locationUrl: string;
  hoursDays: string;
  hoursOpen: string;
  hoursClose: string;
  plan: string;
  industry: string;
  country: string;
  currency: string;
  timezone: string;
  storePrompt: string;
  trialEndsAt: string | null;
  setupPaid: boolean;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  mtaaniEnabled?: boolean;
  mtaaniAccount: string;
  mtaaniPoints?: MtaaniPoint[];
  vatInclusiveLabel?: boolean;
  mpesaShortcode: string;
  mpesaPasskey: string;
  mpesaConsumerKey: string;
  mpesaConsumerSecret: string;
  stripePublishableKey: string;
  stripeSecretKey: string;
  deliveryEstimateConfig?: DeliveryEstimateConfig | null;
  deliveryProviders?: ShopDeliveryProviderConfig[];
  packagingPresets?: PackagingPreset[];
  defaultPackagingWeightKg?: number | null;
  handlingFeeCents?: number;
  vatRatePct?: number | null;
};

export type FooterItem = { id: string; kind: string; title: string; body: string; sort: number };
export type HelpItem = { id: string; question: string; answer: string; sort: number };
export type StockAlert = { id: string; productId: string; colorName: string; sizeLabel: string };

export type MainCategory = {
  id: string;
  slug: string;
  name: string;
  sort: number;
  shared?: boolean;
  sourceId?: string;
  sourceKind?: string;
};

export type SourceShop = {
  id: string;
  slug: string;
  name: string;
  location: string;
  locationUrl: string;
  pickupAddress: string;
  deliveryEstimateConfig?: DeliveryEstimateConfig | null;
};

export type Hero = {
  id: string;
  slot: string;
  department: string | null;
  sort: number;
  eyebrow: string;
  headline: string;
  image: string;
  buttonLabel: string;
};

export type Highlight = { id: string; image: string; sort: number; productId: string | null; productName: string | null; categoryName: string };
export type Category = { id: string; name: string; department: Department; sort: number };
export type ProductColor = { id: string; name: string; hex: string; sort: number };
export type ProductSize = { id: string; label: string; sort: number; inStock: boolean };
export type ProductStock = {
  colorName: string;
  sizeLabel: string;
  quantity: number;
  hidden?: boolean;
  weightKg?: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  shippingCategory?: string | null;
};
export type ProductImage = { id: string; image: string; alt: string; colorId: string | null; sort: number };
export type ProductDepartment = { department: Department; category: string };

export type Product = {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  deliveryReturns: string;
  priceCents: number;
  compareAtPriceCents: number | null;
  badge: string | null;
  gender: Gender;
  kids: boolean;
  active: boolean;
  membersOnly: boolean;
  departments: ProductDepartment[];
  colors: ProductColor[];
  sizes: ProductSize[];
  stock: ProductStock[];
  images: ProductImage[];
  tags: string[];
  sourceShop: SourceShop;
  details?: Record<string, string>;
  seoTitle?: string;
  seoDescription?: string;
  listingKind?: "product" | "service";
  serviceMeta?: ServiceMeta;
  socialCaptions?: SocialCaptions;
  weightKg?: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  shippingCategory?: string | null;
};

export type StorefrontPayload = {
  storeId: string;
  settings: StoreSettings;
  departments: MainCategory[];
  heroes: Hero[];
  highlights: Highlight[];
  categories: Category[];
  products: Product[];
  footer: FooterItem[];
  help: HelpItem[];
  payments: {
    stripe: boolean;
    stripePublishableKey: string | null;
    mpesa: boolean;
  };
  fulfillmentOptions: {
    pickup: boolean;
    delivery: boolean;
    mtaani: boolean;
    deliveryProviders: {
      id: string;
      name: string;
      instructions: string;
      logoPath?: string;
      enabled?: boolean;
      feeCents?: number;
      minDays?: number;
      maxDays?: number;
      zones?: DeliveryZone[];
      displayOrder?: number;
    }[];
    usesCatalogueProviders?: boolean;
    hasActiveRateCards?: boolean;
    fastestDeliveryDays?: { minDays: number; maxDays: number } | null;
    pickupLocations: { id: string; name: string; address: string; instructions: string; isDefault?: boolean }[];
    mtaaniPoints?: MtaaniPoint[];
  };
};

export type FilterState = {
  category: string | null;
  genders: Gender[];
  kids: KidsChoice[];
  prices: PriceBand[];
  sale: boolean;
  sizes: string[];
  colors: string[];
  tags: string[];
};

export type FilterChip = "gender" | "kids" | "price" | "sale" | "size" | "color" | "tag";

export type BagLine = {
  key: string;
  productId: string;
  size: string | null;
  color: string | null;
  quantity: number;
};

export type KnownOrder = {
  orderId: string;
  orderNumber: string;
  email: string;
};

export type OrderReceiptItem = {
  name: string;
  subtitle: string;
  size: string | null;
  color: string | null;
  quantity: number;
  unitPriceCents: number;
  image: string;
};

export type OrderReceipt = {
  orderId: string;
  orderNumber: string;
  status: string;
  statusDetail: string | null;
  email: string;
  fullName: string;
  phone: string;
  fulfillment: "delivery" | "pickup" | "mtaani" | "details";
  area: string | null;
  street: string | null;
  note: string | null;
  pickupAddress: string | null;
  deliveryProvider?: string | null;
  deliveryProviderName?: string | null;
  pickupPointId?: string | null;
  pickupPointName?: string | null;
  pickupPointAddress?: string | null;
  deliveryDestination?: string | null;
  deliveryZone?: DeliveryZone | null;
  deliveryEstimateLabel?: string | null;
  deliveryEstimateMinDate?: string | null;
  deliveryEstimateMaxDate?: string | null;
  deliveryEstimateMinDays?: number | null;
  deliveryEstimateMaxDays?: number | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  deliveryBuilding?: string | null;
  deliveryInstructions?: string | null;
  vatInclusiveLabel?: boolean;
  deliveryService?: string | null;
  deliveryRateCardVersion?: number | null;
  deliveryZoneIsRemote?: boolean | null;
  deliveryActualWeightKg?: number | null;
  deliveryVolumetricWeightKg?: number | null;
  deliveryChargeableWeightKg?: number | null;
  deliveryDimensions?: ShippingDimensions | null;
  deliveryPackagingPreset?: string | null;
  deliveryIsEstimated?: boolean;
  deliveryPriceBreakdown?: DeliveryPriceBreakdown | null;
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  paymentMethod: string;
  mpesaReceipt: string | null;
  currency: "KES" | "GBP";
  createdAt: string;
  orderKind?: "product" | "service";
  bookingMeta?: BookingMeta | null;
  items: OrderReceiptItem[];
};

export const emptyFilters: FilterState = {
  category: null,
  genders: [],
  kids: [],
  prices: [],
  sale: false,
  sizes: [],
  colors: [],
  tags: [],
};

export function departmentLabel(department: string, departments: { slug: string; name: string }[] = []) {
  return departments.find((item) => item.slug === department)?.name ?? department;
}

export function departmentHeading(department: string, departments: { slug: string; name: string }[] = []) {
  return departmentLabel(department, departments);
}
