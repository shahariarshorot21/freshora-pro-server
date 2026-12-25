import 'dotenv/config';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import env from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { ROLES } from '../constants/index.js';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { Store } from '../models/Store.js';
import { User } from '../models/User.js';

interface CategorySeed {
  slug: string;
  name: string;
  description: string;
  imageUrl: string;
}

interface ProductSeed {
  sku: string;
  slug: string;
  name: string;
  categorySlug: string;
  description: string;
  imageUrl: string;
  price: number;
  compareAtPrice?: number;
  unit: string;
  stock: number;
  isFeatured?: boolean;
}

// Every category and product image below is a distinct, license-free photo
// whose subject matches the category/product it is assigned to.
const CATEGORY_SEEDS: CategorySeed[] = [
  {
    slug: 'fresh-vegetables',
    name: 'Fresh Vegetables',
    description: 'Crisp, farm-fresh vegetables picked for everyday cooking.',
    imageUrl: 'https://images.unsplash.com/photo-1566385101042-1a0aa0c1268c?q=80&w=800&auto=format&fit=crop',
  },
  {
    slug: 'fruits',
    name: 'Fruits',
    description: 'Seasonal orchard fruits and berries, fresh and naturally sweet.',
    imageUrl: 'https://images.unsplash.com/photo-1619566636858-adf3ef46400b?q=80&w=800&auto=format&fit=crop',
  },
  {
    slug: 'dairy-and-eggs',
    name: 'Dairy & Eggs',
    description: 'Farm eggs, milk, yogurt and cheese kept chilled for freshness.',
    imageUrl: 'https://images.unsplash.com/photo-1628088062854-d1870b4553da?q=80&w=800&auto=format&fit=crop',
  },
  {
    slug: 'pantry-staples',
    name: 'Pantry Staples',
    description: 'Everyday grains, oils, oats and coffee for a well-stocked kitchen.',
    imageUrl: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?q=80&w=800&auto=format&fit=crop',
  },
];

const PRODUCT_SEEDS: ProductSeed[] = [
  // Fresh Vegetables
  {
    sku: 'FH-VEG-001',
    slug: 'roma-tomatoes',
    name: 'Roma Tomatoes',
    categorySlug: 'fresh-vegetables',
    description: 'Firm, ripe Roma tomatoes with a rich, meaty texture—ideal for sauces, salads and roasting.',
    imageUrl: 'https://images.pexels.com/photos/673673/pexels-photo-673673.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 3.49,
    compareAtPrice: 4.29,
    unit: '1 kg',
    stock: 48,
    isFeatured: true,
  },
  {
    sku: 'FH-VEG-002',
    slug: 'baby-spinach',
    name: 'Baby Spinach',
    categorySlug: 'fresh-vegetables',
    description: 'Tender, washed baby spinach leaves with a mild flavour, perfect for salads and smoothies.',
    imageUrl: 'https://images.pexels.com/photos/2325843/pexels-photo-2325843.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 2.99,
    unit: '200 g',
    stock: 35,
  },
  {
    sku: 'FH-VEG-003',
    slug: 'organic-carrots',
    name: 'Organic Carrots',
    categorySlug: 'fresh-vegetables',
    description: 'Sweet, crunchy organic carrots with bright orange colour, great raw, roasted or in soups.',
    imageUrl: 'https://images.pexels.com/photos/143133/pexels-photo-143133.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 2.49,
    unit: '1 kg',
    stock: 60,
  },
  {
    sku: 'FH-VEG-004',
    slug: 'broccoli-crowns',
    name: 'Broccoli Crowns',
    categorySlug: 'fresh-vegetables',
    description: 'Fresh, tight-headed broccoli crowns with crisp stalks, ideal for steaming and stir-fries.',
    imageUrl: 'https://images.pexels.com/photos/7454754/pexels-photo-7454754.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 3.29,
    unit: '1 lb',
    stock: 28,
  },
  {
    sku: 'FH-VEG-005',
    slug: 'red-bell-peppers',
    name: 'Red Bell Peppers',
    categorySlug: 'fresh-vegetables',
    description: 'Glossy sweet red bell peppers, crisp and juicy for slicing, stuffing or grilling.',
    imageUrl: 'https://images.pexels.com/photos/7543205/pexels-photo-7543205.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 4.19,
    compareAtPrice: 4.99,
    unit: '500 g',
    stock: 32,
  },

  // Fruits
  {
    sku: 'FH-FRU-001',
    slug: 'honeycrisp-apples',
    name: 'Honeycrisp Apples',
    categorySlug: 'fruits',
    description: 'Naturally sweet, exceptionally crisp Honeycrisp apples, hand-selected for freshness.',
    imageUrl: 'https://images.pexels.com/photos/28698832/pexels-photo-28698832.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 4.99,
    unit: '1 kg',
    stock: 42,
    isFeatured: true,
  },
  {
    sku: 'FH-FRU-002',
    slug: 'cavendish-bananas',
    name: 'Cavendish Bananas',
    categorySlug: 'fruits',
    description: 'Ripe yellow Cavendish bananas, creamy and sweet—a quick everyday snack or breakfast staple.',
    imageUrl: 'https://images.pexels.com/photos/2238316/pexels-photo-2238316.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 2.79,
    unit: '1 dozen',
    stock: 55,
  },
  {
    sku: 'FH-FRU-003',
    slug: 'fresh-strawberries',
    name: 'Fresh Strawberries',
    categorySlug: 'fruits',
    description: 'Bright red, juicy strawberries picked at peak ripeness for desserts, yogurt and snacking.',
    imageUrl: 'https://images.pexels.com/photos/6968565/pexels-photo-6968565.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 5.49,
    compareAtPrice: 6.49,
    unit: '500 g',
    stock: 24,
    isFeatured: true,
  },
  {
    sku: 'FH-FRU-004',
    slug: 'navel-oranges',
    name: 'Navel Oranges',
    categorySlug: 'fruits',
    description: 'Seedless, easy-to-peel navel oranges bursting with sweet citrus juice.',
    imageUrl: 'https://images.pexels.com/photos/4096903/pexels-photo-4096903.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 3.99,
    unit: '1 kg',
    stock: 40,
  },
  {
    sku: 'FH-FRU-005',
    slug: 'blueberries',
    name: 'Blueberries',
    categorySlug: 'fruits',
    description: 'Plump, sweet-tart blueberries, perfect for breakfast bowls, baking or eating by the handful.',
    imageUrl: 'https://images.pexels.com/photos/70862/pexels-photo-70862.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 6.29,
    unit: '250 g',
    stock: 20,
  },

  // Dairy & Eggs
  {
    sku: 'FH-DAI-001',
    slug: 'farm-fresh-eggs',
    name: 'Farm Fresh Eggs',
    categorySlug: 'dairy-and-eggs',
    description: 'A carton of large, farm-fresh eggs with rich golden yolks for baking and everyday meals.',
    imageUrl: 'https://images.pexels.com/photos/6294163/pexels-photo-6294163.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 4.49,
    unit: '12 pcs',
    stock: 36,
    isFeatured: true,
  },
  {
    sku: 'FH-DAI-002',
    slug: 'whole-milk',
    name: 'Whole Milk',
    categorySlug: 'dairy-and-eggs',
    description: 'Fresh, creamy whole milk in a glass bottle, carefully chilled from dairy to doorstep.',
    imageUrl: 'https://images.pexels.com/photos/5946724/pexels-photo-5946724.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 3.29,
    unit: '1 L',
    stock: 30,
  },
  {
    sku: 'FH-DAI-003',
    slug: 'greek-yogurt',
    name: 'Greek Yogurt',
    categorySlug: 'dairy-and-eggs',
    description: 'Thick, strained Greek yogurt with a tangy taste and smooth texture, lovely with honey or fruit.',
    imageUrl: 'https://images.pexels.com/photos/5620413/pexels-photo-5620413.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 4.79,
    unit: '500 g',
    stock: 26,
  },
  {
    sku: 'FH-DAI-004',
    slug: 'aged-cheddar-cheese',
    name: 'Aged Cheddar Cheese',
    categorySlug: 'dairy-and-eggs',
    description: 'Sharp, smoothly aged cheddar with a rich flavour that melts beautifully.',
    imageUrl: 'https://images.pexels.com/photos/6004715/pexels-photo-6004715.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 5.99,
    compareAtPrice: 6.99,
    unit: '250 g',
    stock: 22,
  },

  // Pantry Staples
  {
    sku: 'FH-PAN-001',
    slug: 'basmati-rice',
    name: 'Basmati Rice',
    categorySlug: 'pantry-staples',
    description: 'Long-grain aromatic basmati rice that cooks up light, fluffy and fragrant.',
    imageUrl: 'https://images.pexels.com/photos/31555431/pexels-photo-31555431.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 8.99,
    unit: '2 kg',
    stock: 25,
  },
  {
    sku: 'FH-PAN-002',
    slug: 'extra-virgin-olive-oil',
    name: 'Extra Virgin Olive Oil',
    categorySlug: 'pantry-staples',
    description: 'Cold-pressed extra virgin olive oil with a fruity aroma for dressings and cooking.',
    imageUrl: 'https://images.pexels.com/photos/6213751/pexels-photo-6213751.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 11.49,
    compareAtPrice: 13.49,
    unit: '500 ml',
    stock: 18,
  },
  {
    sku: 'FH-PAN-003',
    slug: 'rolled-oats',
    name: 'Rolled Oats',
    categorySlug: 'pantry-staples',
    description: 'Whole-grain rolled oats for hearty porridge, overnight oats and home baking.',
    imageUrl: 'https://images.pexels.com/photos/14454428/pexels-photo-14454428.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 4.29,
    unit: '1 kg',
    stock: 34,
  },
  {
    sku: 'FH-PAN-004',
    slug: 'arabica-coffee-beans',
    name: 'Arabica Coffee Beans',
    categorySlug: 'pantry-staples',
    description: 'Medium-roasted Arabica coffee beans with balanced body and a smooth, aromatic finish.',
    imageUrl: 'https://images.pexels.com/photos/33220155/pexels-photo-33220155.jpeg?auto=compress&cs=tinysrgb&w=900',
    price: 12.99,
    unit: '500 g',
    stock: 16,
    isFeatured: true,
  },
];

const STORE_SEED = {
  slug: 'greenbasket-fresh-store',
  name: 'GreenBasket Fresh Store',
  description: 'Fresh produce, dairy and pantry essentials sourced daily for FresHora shoppers.',
  address: {
    line1: '12 Market Lane',
    city: 'Dhaka',
    postalCode: '1200',
    country: 'Bangladesh',
  },
  contact: { phone: '+880 1700 000000' },
  openingHours: '08:00 - 22:00',
};

function configureCloudinary(): void {
  if (!env.cloudinaryConfigured) return;
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

async function resolveImage(url: string, publicId: string): Promise<{ url: string; publicId?: string }> {
  if (!env.cloudinaryConfigured) return { url };
  try {
    const result = await cloudinary.uploader.upload(url, {
      folder: `${env.CLOUDINARY_FOLDER}/catalog`,
      public_id: publicId,
      resource_type: 'image',
      overwrite: false,
    });
    return { url: result.secure_url, publicId: result.public_id };
  } catch (error) {
    console.warn(`Cloudinary upload skipped for ${publicId}: ${error instanceof Error ? error.message : String(error)}`);
    return { url };
  }
}

async function seedCatalog(): Promise<void> {
  await connectDatabase();
  configureCloudinary();

  const categoryIds = new Map<string, mongoose.Types.ObjectId>();
  for (const seed of CATEGORY_SEEDS) {
    // $setOnInsert never overwrites an existing category's _id, name or image.
    const category = await Category.findOneAndUpdate(
      { slug: seed.slug },
      {
        $setOnInsert: {
          slug: seed.slug,
          name: seed.name,
          description: seed.description,
          image: await resolveImage(seed.imageUrl, `category-${seed.slug}`),
          isActive: true,
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!category) throw new Error(`Could not seed category ${seed.slug}`);
    categoryIds.set(seed.slug, category._id);
  }
  console.log(`Categories ready: ${categoryIds.size}`);

  const manager = await User.findOne({ role: ROLES.STORE_MANAGER, isActive: true }).sort({ _id: 1 });
  if (!manager) {
    throw new Error('No active store_manager found in users. Create one (or run npm run seed with ADMIN_EMAIL) before seeding the catalog.');
  }

  const store = await Store.findOneAndUpdate(
    { slug: STORE_SEED.slug },
    {
      $setOnInsert: {
        ...STORE_SEED,
        managerId: manager._id,
        isActive: true,
        isApproved: true,
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
  if (!store) throw new Error('Could not seed store');
  console.log(`Store ready: ${store.name} (${store._id}) managed by ${manager.email}`);

  let inserted = 0;
  let kept = 0;
  for (const seed of PRODUCT_SEEDS) {
    const categoryId = categoryIds.get(seed.categorySlug);
    if (!categoryId) throw new Error(`Missing category for ${seed.sku}`);

    // Never modify or delete an existing product: its _id, prices, stock,
    // images and store relationship may already be referenced by carts/orders.
    const existing = await Product.findOne({
      $or: [{ sku: seed.sku }, { storeId: store._id, slug: seed.slug }],
    });
    if (existing) {
      kept += 1;
      continue;
    }

    const image = await resolveImage(seed.imageUrl, `product-${seed.slug}`);
    await Product.create({
      storeId: store._id,
      categoryId,
      name: seed.name,
      slug: seed.slug,
      description: seed.description,
      sku: seed.sku,
      images: [image],
      price: seed.price,
      ...(seed.compareAtPrice ? { compareAtPrice: seed.compareAtPrice } : {}),
      unit: seed.unit,
      stock: seed.stock,
      isActive: true,
      isFeatured: Boolean(seed.isFeatured),
      approvalStatus: 'approved',
    });
    inserted += 1;
  }

  const products = await Product.find({ sku: { $in: PRODUCT_SEEDS.map((p) => p.sku) } }).lean();
  const names = products.map((p) => p.name);
  const images = products.map((p) => p.images?.[0]?.url);
  const skus = products.map((p) => p.sku);
  if (new Set(names).size !== names.length || new Set(images).size !== images.length || new Set(skus).size !== skus.length) {
    throw new Error('Catalog integrity check failed: duplicate name, SKU or image detected');
  }

  // Mark pre-existing catalog products approved without altering their other fields.
  const legacyApproved = await Product.updateMany(
    { sku: { $in: PRODUCT_SEEDS.map((p) => p.sku) }, approvalStatus: { $ne: 'approved' } },
    { $set: { approvalStatus: 'approved' } },
  );

  console.log(`Catalog seed complete: ${inserted} inserted, ${kept} existing products kept unchanged, ${legacyApproved.modifiedCount} marked approved.`);
  console.log(`Verified ${products.length} products with unique names, SKUs and images.`);
}

seedCatalog()
  .catch((err) => {
    console.error('Catalog seed failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase().catch(() => undefined);
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => undefined);
    }
  });
