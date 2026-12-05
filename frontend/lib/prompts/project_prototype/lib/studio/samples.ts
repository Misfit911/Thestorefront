import type { CategoryId, FieldValue, FieldValues, ProductImage } from './types'

const ai = (value: string): FieldValue => ({ value, source: 'ai' })
const user = (value: string): FieldValue => ({ value, source: 'user' })
const verify = (value: string): FieldValue => ({ value, source: 'verify' })
const missing = (): FieldValue => ({ value: '', source: 'missing' })

type CopySet = {
  shortDescription: string
  description: string
  seoTitle: string
  seoDescription: string
  slug: string
  instagramCaption: string
  facebookPost: string
  tiktokCaption: string
  hashtags: string
  promoHeadline: string
  callToAction: string
}

function generatedCopy(copy: CopySet): FieldValues {
  return Object.fromEntries(
    Object.entries(copy).map(([key, value]) => [key, ai(value)]),
  )
}

export const SAMPLE_IMAGES: Record<CategoryId, ProductImage[]> = {
  electronics: [
    { src: '/products/s24-ultra-front.png', alt: 'Front view with the screen on' },
    { src: '/products/s24-ultra-back.png', alt: 'Back view with the camera cluster' },
    { src: '/products/s24-ultra-side.png', alt: 'Side profile and metal frame' },
    { src: '/products/s24-ultra-accessories.png', alt: 'Included accessories' },
  ],
  fashion: [
    { src: '/products/linen-shirt-sage.png', alt: 'Sage colour group' },
    { src: '/products/linen-shirt-white.png', alt: 'White colour group' },
    { src: '/products/linen-shirt-navy.png', alt: 'Navy colour group' },
  ],
  furniture: [
    { src: '/products/oak-lounge-chair.png', alt: 'Three-quarter angle' },
    { src: '/products/oak-lounge-chair-detail.png', alt: 'Oak joinery and wool detail' },
  ],
  beauty: [{ src: '/products/vitamin-c-serum.png', alt: 'Serum bottle with dropper' }],
  sports: [{ src: '/products/trail-runner.png', alt: 'Trail shoes, three-quarter view' }],
  general: [{ src: '/products/pour-over-set.png', alt: 'Pour-over set' }],
}

export const SAMPLE_PROMPTS: Record<CategoryId, string> = {
  electronics:
    'Samsung Galaxy S24 Ultra, 256GB, titanium grey, excellent condition, includes original box and charging cable. Selling for KES 115,000. We have five units available.',
  fashion:
    'Relaxed linen button-up shirt in sage, white and navy. 100% European linen, sizes S to XL, casual everyday wear. Brand is Kiln & Thread. KES 4,500. 42 pieces in total across the three colours.',
  furniture:
    'Oak lounge armchair from Hearth & Oak, solid oak frame with a grey wool seat cushion. 78 cm wide, 82 cm deep, 74 cm tall, about 14 kg. For living rooms. New, KES 68,000. Two left in the showroom.',
  beauty:
    'Lumen Skin vitamin C brightening serum, 30 ml, 15% vitamin C, fragrance free, for all skin types. Made in South Africa. Apply morning and evening. Use within 24 months of opening. KES 2,900.',
  sports:
    'Ridgeline Trail Runner 2 running shoes in forest green and orange. Sizes 40 to 45, about 260 g per shoe, built for trail running on rough ground. KES 8,900. Six pairs in stock.',
  general:
    'Ember and Clay speckled stoneware pour-over set: dripper, 600 ml carafe and two cups. Handmade, dishwasher safe. Good for home or as a gift. KES 6,500. Twelve sets available.',
}

export const SAMPLE_GENERATIONS: Record<CategoryId, FieldValues> = {
  electronics: {
    name: user('Samsung Galaxy S24 Ultra 256GB Titanium Grey'),
    brand: user('Samsung'),
    sku: missing(),
    barcode: missing(),
    subcategory: ai('Smartphones'),
    price: user('115000'),
    costPrice: missing(),
    quantity: user('5'),
    tags: ai('Samsung, Flagship, Android, 5G, Titanium Grey'),
    manufacturer: ai('Samsung'),
    model: user('Galaxy S24 Ultra'),
    storage: user('256GB'),
    ram: verify('12GB'),
    screenSize: verify('6.8 inches'),
    processor: verify('Snapdragon 8 Gen 3'),
    operatingSystem: verify('Android 14 with One UI 6.1'),
    battery: verify('5000 mAh'),
    colour: user('Titanium Grey'),
    networkCompatibility: verify('5G and 4G LTE'),
    connectivity: verify('Wi-Fi 7, Bluetooth 5.3, NFC'),
    condition: user('Excellent'),
    warranty: missing(),
    accessories: user('Original box, USB-C charging cable'),
    ...generatedCopy({
      shortDescription:
        'Flagship 256GB smartphone in titanium grey, excellent condition, with original box and charger.',
      description:
        'The Samsung Galaxy S24 Ultra in titanium grey with 256GB storage, in excellent condition. Supplied with the original box and a USB-C charging cable. Specifications marked Verify should be confirmed before publishing.',
      seoTitle: 'Samsung Galaxy S24 Ultra 256GB Titanium Grey, Excellent Condition',
      seoDescription:
        'Buy a Samsung Galaxy S24 Ultra 256GB in titanium grey, excellent condition, with original box and charger. KES 115,000.',
      slug: 'samsung-galaxy-s24-ultra-256gb-titanium-grey',
      instagramCaption:
        'Titanium grey. 256GB. Excellent condition with the box and charger. Five units available. Link in bio.',
      facebookPost:
        'Samsung Galaxy S24 Ultra, 256GB, titanium grey, excellent condition, with original box and charging cable. KES 115,000 and five units available. Message us to reserve yours.',
      tiktokCaption: 'Flagship phone, excellent condition, KES 115,000. Only five left.',
      hashtags: '#SamsungGalaxy #S24Ultra #PhoneDeals #Nairobi #UsedPhones',
      promoHeadline: 'Flagship power, five units left',
      callToAction: 'Reserve yours today',
    }),
  },
  fashion: {
    name: user('Relaxed Linen Button-Up Shirt'),
    brand: user('Kiln & Thread'),
    sku: user('KT-LIN-SHIRT'),
    barcode: missing(),
    subcategory: ai('Shirts'),
    price: user('4500'),
    costPrice: user('2100'),
    quantity: user('42'),
    tags: ai('Linen, Shirt, Summer, Casual, Relaxed fit'),
    gender: missing(),
    clothingType: ai('Shirt'),
    sizes: user('S, M, L, XL'),
    colour: user('Sage, White, Navy'),
    material: user('100% European linen'),
    fit: user('Relaxed'),
    style: verify('Casual'),
    pattern: ai('Solid'),
    season: verify('Spring and summer'),
    careInstructions: verify('Machine wash cold, line dry'),
    sizeGuide: missing(),
    variations: ai('Sage, White, Navy in S to XL'),
    ...generatedCopy({
      shortDescription: 'Relaxed-fit European linen shirt in sage, white and navy.',
      description:
        'A relaxed-fit button-up shirt in breathable 100% European linen. Available in sage, white and navy, sizes S to XL. Designed for warm days and easy everyday wear.',
      seoTitle: 'Relaxed Linen Button-Up Shirt, Sage White Navy | Kiln & Thread',
      seoDescription:
        'Shop the relaxed linen button-up shirt in sage, white and navy. 100% European linen, sizes S to XL, KES 4,500.',
      slug: 'relaxed-linen-button-up-shirt',
      instagramCaption:
        'Three colours, one easy shirt. Breathable European linen for warm days. Sage, white or navy.',
      facebookPost:
        'Our relaxed linen button-up is back in sage, white and navy. Sizes S to XL, KES 4,500. Tag someone who needs this for the weekend.',
      tiktokCaption: 'Linen shirt in three colours, KES 4,500. Which one are you?',
      hashtags: '#LinenShirt #SummerStyle #KilnAndThread #NairobiFashion',
      promoHeadline: 'Linen season, three colours',
      callToAction: 'Shop the colours',
    }),
  },
  furniture: {
    name: user('Oak Lounge Armchair'),
    brand: user('Hearth & Oak'),
    sku: user('HO-LNG-OAK-GRY'),
    barcode: missing(),
    subcategory: ai('Armchairs'),
    price: user('68000'),
    costPrice: user('39000'),
    quantity: user('2'),
    tags: ai('Oak, Armchair, Living room, Mid-century'),
    furnitureType: ai('Lounge armchair'),
    material: user('Solid oak frame, grey wool upholstery'),
    dimensions: user('78 × 82 × 74 cm'),
    weight: user('About 14 kg'),
    colour: ai('Natural oak with grey'),
    finish: verify('Matte oil finish'),
    roomType: user('Living room'),
    assembly: missing(),
    careInstructions: verify('Vacuum the fabric and spot clean with a damp cloth'),
    warranty: missing(),
    ...generatedCopy({
      shortDescription: 'Solid oak lounge armchair with a grey wool seat cushion.',
      description:
        'A lounge armchair with a solid oak frame and a grey wool seat cushion. Sized for living rooms at 78 cm wide, 82 cm deep and 74 cm tall.',
      seoTitle: 'Oak Lounge Armchair with Grey Wool Cushion | Hearth & Oak',
      seoDescription:
        'Solid oak lounge armchair with grey wool upholstery. 78 cm wide, KES 68,000. Two in stock.',
      slug: 'oak-lounge-armchair-grey-wool',
      instagramCaption: 'Solid oak, soft wool, made to sit in. Two left in the showroom.',
      facebookPost:
        'The Oak Lounge Armchair brings solid oak and a grey wool cushion to your living room. KES 68,000, two left. Visit the showroom to sit in it first.',
      tiktokCaption: 'Sit down. You will want this chair. KES 68,000.',
      hashtags: '#OakFurniture #LivingRoom #HomeDecor #NairobiInteriors',
      promoHeadline: 'Solid oak, two left',
      callToAction: 'Book a showroom visit',
    }),
  },
  beauty: {
    name: user('Vitamin C Brightening Serum 30ml'),
    brand: user('Lumen Skin'),
    sku: user('LS-VITC-30'),
    barcode: missing(),
    subcategory: ai('Serums'),
    price: user('2900'),
    costPrice: user('1100'),
    quantity: user('118'),
    tags: ai('Vitamin C, Serum, Brightening, Fragrance free'),
    productType: ai('Facial serum'),
    skinHairCompatibility: user('All skin types'),
    ingredients: missing(),
    volume: user('30 ml'),
    applicationInstructions: verify('Apply 3 to 4 drops to clean skin, morning and evening'),
    benefits: ai('Brightens the look of dull skin and evens tone'),
    fragrance: user('Fragrance free'),
    expiry: user('24 months after opening'),
    manufacturer: missing(),
    ...generatedCopy({
      shortDescription: 'Fragrance-free 15% vitamin C serum for brighter-looking skin.',
      description:
        'A fragrance-free vitamin C serum in a 30 ml dropper bottle, suitable for all skin types. Use morning and evening on clean skin, then follow with moisturiser.',
      seoTitle: 'Vitamin C Brightening Serum 30ml | Lumen Skin',
      seoDescription:
        'Fragrance-free vitamin C serum, 30 ml, for all skin types. Made in South Africa. KES 2,900.',
      slug: 'vitamin-c-brightening-serum-30ml',
      instagramCaption: 'Bright, fragrance-free and made for every skin type. 30 ml, KES 2,900.',
      facebookPost:
        'Lumen Skin Vitamin C Brightening Serum, 30 ml. Fragrance free and suitable for all skin types. KES 2,900. Scheduled to go live tomorrow evening.',
      tiktokCaption: 'My morning routine in 30 seconds. Vitamin C, KES 2,900.',
      hashtags: '#VitaminC #SkinCare #GlowRoutine #NairobiBeauty',
      promoHeadline: 'Brighter skin, every morning',
      callToAction: 'Add to your routine',
    }),
  },
  sports: {
    name: user('Ridgeline Trail Runner 2'),
    brand: user('Ridgeline'),
    sku: user('RL-TR2-FG'),
    barcode: missing(),
    subcategory: ai('Running shoes'),
    price: user('8900'),
    costPrice: user('5200'),
    quantity: user('0'),
    tags: ai('Trail running, Lightweight, Running shoes, Outdoors'),
    equipmentType: ai('Trail running shoes'),
    material: verify('Engineered mesh upper'),
    size: user('40 to 45'),
    weight: verify('About 260 g per shoe'),
    intendedActivity: user('Trail running'),
    skillLevel: verify('Intermediate'),
    colour: user('Forest green and orange'),
    technicalSpecifications: verify('4 mm lugs and a rock plate in the midsole'),
    ...generatedCopy({
      shortDescription: 'Lightweight trail runners in forest green and orange, sizes 40 to 45.',
      description:
        'Lightweight trail running shoes in forest green and orange. Built for rough ground with a lugged outsole and a rock plate for protection.',
      seoTitle: 'Ridgeline Trail Runner 2 Lightweight Trail Shoes',
      seoDescription:
        'Ridgeline Trail Runner 2 trail running shoes, about 260 g, sizes 40 to 45. KES 8,900.',
      slug: 'ridgeline-trail-runner-2',
      instagramCaption: 'Built for rough ground. 260 g of trail-ready grip. Sizes 40 to 45.',
      facebookPost:
        'Ridgeline Trail Runner 2 shoes for trail running, about 260 g per shoe. KES 8,900. Restock coming soon, join the waitlist.',
      tiktokCaption: 'Trail shoes that feel light on the climb. KES 8,900.',
      hashtags: '#TrailRunning #RunWild #TrailShoes #NairobiRuns',
      promoHeadline: 'Light on the climb',
      callToAction: 'Join the restock list',
    }),
  },
  general: {
    name: user('Speckled Stoneware Pour-Over Set'),
    brand: user('Ember & Clay'),
    sku: user('EC-POUR-SET'),
    barcode: missing(),
    subcategory: ai('Coffee brewing'),
    price: user('6500'),
    costPrice: user('2800'),
    quantity: user('12'),
    tags: ai('Pour-over, Stoneware, Coffee, Handmade, Gift'),
    custom1: { value: 'Speckled stoneware', source: 'user', label: 'Material' },
    custom2: { value: 'Dripper, 600 ml carafe, two cups', source: 'ai', label: 'Included in the set' },
    custom3: { value: 'Dishwasher safe', source: 'verify', label: 'Care' },
    ...generatedCopy({
      shortDescription: 'Handmade speckled stoneware pour-over set for two.',
      description:
        'A handmade stoneware pour-over set with a dripper, a 600 ml carafe and two cups. Each piece is glazed by hand, so speckles vary slightly.',
      seoTitle: 'Speckled Stoneware Pour-Over Coffee Set | Ember & Clay',
      seoDescription:
        'Handmade speckled stoneware pour-over set with dripper, carafe and two cups. KES 6,500.',
      slug: 'speckled-stoneware-pour-over-set',
      instagramCaption: 'Handmade stoneware, slow mornings. Dripper, carafe and two cups.',
      facebookPost:
        'Ember & Clay pour-over set: handmade speckled stoneware with dripper, carafe and two cups. KES 6,500, a good gift for coffee lovers.',
      tiktokCaption: 'Slow coffee, handmade ceramics. KES 6,500.',
      hashtags: '#PourOver #Stoneware #SlowCoffee #HandmadeGifts',
      promoHeadline: 'Slow mornings, handmade',
      callToAction: 'Order your set',
    }),
  },
}
