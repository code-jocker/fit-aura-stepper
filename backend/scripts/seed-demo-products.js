/**
 * Idempotent demo catalog seeder for MBABAZI CLOSET.
 * Inserts 500 distinct products with unique SKUs, slugs and stable image URLs.
 * Set SEED_DEMO_PRODUCTS=true for one deployment, then remove the variable.
 */
const mongoose = require('mongoose');
const Product = require('../models/Product');

const CATALOG = [
  { category: 'Sneakers', subcategory: 'Lifestyle', models: ['Street Runner', 'Cloud Flex', 'Retro Court', 'Urban Pace', 'Everyday Knit'] },
  { category: 'Sportswear', subcategory: 'Training', models: ['Performance Tee', 'DryFit Top', 'Training Tank', 'Motion Shirt', 'Active Polo'] },
  { category: 'Athleisure', subcategory: 'Casual wear', models: ['Relaxed Hoodie', 'Track Jacket', 'Studio Sweatshirt', 'Jogger Set', 'Weekend Crew'] },
  { category: 'Trousers', subcategory: 'Bottoms', models: ['Tapered Jogger', 'Flex Chino', 'Classic Cargo', 'Slim Track Pant', 'Everyday Trouser'] },
  { category: 'T-Shirts', subcategory: 'Tops', models: ['Essential Cotton Tee', 'Graphic Tee', 'Premium Oversized Tee', 'Classic Crew Tee', 'Soft Jersey Tee'] },
  { category: 'Jackets', subcategory: 'Outerwear', models: ['Lightweight Windbreaker', 'Puffer Jacket', 'Coach Jacket', 'Zip Shell', 'Everyday Bomber'] },
  { category: 'Bags', subcategory: 'Accessories', models: ['Urban Backpack', 'Gym Duffel', 'Crossbody Bag', 'Mini Sling', 'Daily Tote'] },
  { category: 'Accessories', subcategory: 'Lifestyle', models: ['Sport Cap', 'Knit Beanie', 'Crew Socks Pack', 'Training Gloves', 'Everyday Belt'] },
  { category: 'Running', subcategory: 'Performance footwear', models: ['Road Runner', 'Trail Grip', 'Tempo Sprint', 'Cushion Pro', 'Long Distance'] },
  { category: 'Kids', subcategory: 'Kids fashion', models: ['Junior Runner', 'Mini Court Sneaker', 'Kids Active Set', 'School Sport Tee', 'Youth Track Jacket'] }
];

const COLORS = ['Black', 'White', 'Navy', 'Stone', 'Olive', 'Burgundy', 'Sky Blue', 'Charcoal', 'Sand', 'Forest Green'];
const EDITIONS = ['Core', 'Essential', 'Classic', 'Modern', 'Premium'];
const AUDIENCES = ['men', 'women', 'unisex', 'kids'];
const imageUrl = (n) => 'https://picsum.photos/seed/mbabazi-closet-product-' + String(n).padStart(4, '0') + '/720/900';

async function seedDemoProducts(count = 500) {
  let ownsConnection = false;
  if (mongoose.connection.readyState === 0) {
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required to seed demo products.');
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 20000 });
    ownsConnection = true;
  }

  try {
    const operations = [];
    for (let i = 1; i <= count; i += 1) {
      const category = CATALOG[(i - 1) % CATALOG.length];
      const model = category.models[Math.floor((i - 1) / CATALOG.length) % category.models.length];
      const color = COLORS[Math.floor((i - 1) / 3) % COLORS.length];
      const edition = EDITIONS[Math.floor((i - 1) / 10) % EDITIONS.length];
      const number = String(i).padStart(4, '0');
      const price = 8000 + ((i * 1379) % 72000);
      const name = color + ' ' + model + ' ' + edition + ' ' + number;
      const slug = 'demo-' + number + '-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const doc = {
        name, brand: 'MBABAZI CLOSET', category: category.category, subcategory: category.subcategory,
        audience: AUDIENCES[(i - 1) % AUDIENCES.length], price, description: name + ' from the MBABAZI CLOSET demo collection. Designed for everyday comfort, versatile styling and active lifestyles.',
        shortDescription: color + ' ' + category.category.toLowerCase() + ' from our demo collection.',
        sku: 'DEMO-FIT-' + number, slug, tags: ['demo', 'fit-aura', category.category.toLowerCase(), color.toLowerCase()],
        images: [imageUrl(i)], sizes: category.category === 'Accessories' || category.category === 'Bags' ? ['One Size'] : ['XS', 'S', 'M', 'L', 'XL'],
        colors: [color], stock: 8 + ((i * 17) % 73), lowStockThreshold: 5,
        isNew: i <= 100, isFeatured: i <= 24, isPublished: true, status: 'published',
        publishDate: new Date('2026-01-01T00:00:00.000Z'), metaTitle: name + ' | MBABAZI CLOSET',
        metaDescription: 'Discover ' + name + ' at MBABAZI CLOSET.'
      };
      operations.push({ updateOne: { filter: { sku: doc.sku }, update: { $setOnInsert: doc }, upsert: true } });
    }
    const result = await Product.bulkWrite(operations, { ordered: false });
    const total = await Product.countDocuments({ sku: { $regex: '^DEMO-FIT-' } });
    return { requested: count, inserted: result.upsertedCount || 0, existing: result.matchedCount || 0, totalDemoProducts: total };
  } finally {
    if (ownsConnection) await mongoose.disconnect();
  }
}

module.exports = seedDemoProducts;
if (require.main === module) {
  seedDemoProducts(Number(process.env.DEMO_PRODUCT_COUNT) || 500)
    .then(result => { console.log('Demo catalog seed complete:', result); })
    .catch(error => { console.error('Demo catalog seed failed:', error); process.exitCode = 1; });
}
