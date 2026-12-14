/**
 * Category tree for the Kartzy demo catalogue and the mapping from the source
 * dataset (DummyJSON demo products, free for prototyping) to it.
 */
export interface SubDef { name: string; slug: string }
export interface TopDef { name: string; slug: string; filters: string[]; subs: SubDef[] }

const s = (name: string, slug: string): SubDef => ({ name, slug });

export const CATEGORY_TREE: TopDef[] = [
  { name: 'Mobiles', slug: 'mobiles', filters: ['ram', 'storage', 'color', 'screenSize'], subs: [s('Smartphones', 'smartphones'), s('Mobile Accessories', 'mobile-accessories'), s('Tablets', 'tablets')] },
  { name: 'Electronics', slug: 'electronics', filters: ['ram', 'storage', 'color', 'screenSize'], subs: [s('Laptops', 'laptops'), s('Headphones & Earphones', 'headphones'), s('Smart Speakers', 'smart-speakers'), s('Smart Wearables', 'smart-wearables'), s('Camera Accessories', 'camera-accessories')] },
  { name: 'Fashion', slug: 'fashion', filters: ['color', 'size'], subs: [s("Men's Top Wear", 'mens-top-wear'), s("Men's Footwear", 'mens-footwear'), s("Women's Western Wear", 'womens-western-wear'), s("Women's Footwear", 'womens-footwear'), s("Men's Watches", 'mens-watches'), s("Women's Watches", 'womens-watches'), s('Sunglasses', 'sunglasses'), s('Jewellery', 'jewellery'), s('Handbags', 'handbags')] },
  { name: 'Beauty', slug: 'beauty', filters: ['color'], subs: [s('Makeup', 'makeup'), s('Fragrances', 'fragrances'), s('Skin & Body Care', 'skin-body-care')] },
  { name: 'Home', slug: 'home', filters: ['color'], subs: [s('Home Decor', 'home-decor'), s('Kitchen Tools', 'kitchen-tools'), s('Cookware', 'cookware'), s('Dining & Serveware', 'dining-serveware')] },
  { name: 'Appliances', slug: 'appliances', filters: ['color'], subs: [s('Mixers & Blenders', 'mixers-blenders'), s('Microwave Ovens', 'microwave-ovens'), s('Induction Cooktops', 'induction-cooktops')] },
  { name: 'Toys, Baby Care', slug: 'toys-baby-care', filters: ['color', 'size'], subs: [s("Kids' Clothing", 'kids-clothing'), s('School Essentials', 'school-essentials'), s('Baby Care', 'baby-care')] },
  { name: 'Food & Health', slug: 'food-health', filters: [], subs: [s('Health Supplements', 'health-supplements'), s('Beverages & Snacks', 'beverages-snacks'), s('Pet Food', 'pet-food')] },
  { name: 'Auto Accessories', slug: 'auto-accessories', filters: ['color'], subs: [s('Four Wheelers', 'four-wheelers')] },
  { name: 'Sports & Fitness', slug: 'sports-fitness', filters: ['color'], subs: [s('Cricket', 'cricket'), s('Ball Sports', 'ball-sports'), s('Racket Sports', 'racket-sports'), s('Baseball & Golf', 'baseball-golf')] },
  { name: 'Furniture', slug: 'furniture', filters: ['color'], subs: [s('Beds', 'beds'), s('Sofas', 'sofas'), s('Tables', 'tables'), s('Office Chairs', 'office-chairs'), s('Bathroom Furniture', 'bathroom-furniture'), s('Outdoor Furniture', 'outdoor-furniture')] },
  { name: 'Books', slug: 'books', filters: [], subs: [s('Fiction', 'fiction'), s('Self-Help', 'self-help'), s('Business & Finance', 'business-finance'), s('Technology', 'technology-books'), s("Children's Books", 'childrens-books')] },
  { name: 'Grocery', slug: 'grocery', filters: [], subs: [s('Fruits & Vegetables', 'fruits-vegetables'), s('Staples', 'staples'), s('Dairy & Eggs', 'dairy-eggs'), s('Meat & Seafood', 'meat-seafood')] },
  { name: 'Two Wheelers', slug: 'two-wheelers', filters: ['color'], subs: [s('Motorcycles', 'motorcycles'), s('Scooters', 'scooters')] },
  { name: 'Travel', slug: 'travel', filters: ['color'], subs: [s('Backpacks & Travel Bags', 'travel-bags'), s('Travel Accessories', 'travel-accessories')] },
];

/** Returns the subcategory slug for a source product. */
export function mapSubcategory(srcCategory: string, title: string): string {
  const t = title.toLowerCase();
  switch (srcCategory) {
    case 'smartphones': return 'smartphones';
    case 'tablets': return 'tablets';
    case 'laptops': return 'laptops';
    case 'mobile-accessories':
      if (/airpods|beats|earphone/.test(t)) return 'headphones';
      if (/echo|homepod/.test(t)) return 'smart-speakers';
      if (/watch/.test(t)) return 'smart-wearables';
      if (/pedestal/.test(t)) return 'camera-accessories';
      if (/monopod|selfie stick/.test(t)) return 'travel-accessories';
      return 'mobile-accessories';
    case 'mens-shirts': return 'mens-top-wear';
    case 'mens-shoes': return 'mens-footwear';
    case 'womens-dresses': return 'womens-western-wear';
    case 'tops': return 'kids-clothing';
    case 'womens-shoes': return 'womens-footwear';
    case 'mens-watches': return 'mens-watches';
    case 'womens-watches': return 'womens-watches';
    case 'sunglasses': return 'sunglasses';
    case 'womens-jewellery': return 'jewellery';
    case 'womens-bags': return /backpack|heshe/.test(t) ? 'travel-bags' : 'handbags';
    case 'beauty': return 'makeup';
    case 'fragrances': return 'fragrances';
    case 'skin-care': return 'skin-body-care';
    case 'home-decoration': return /swing/.test(t) ? 'outdoor-furniture' : 'home-decor';
    case 'kitchen-accessories':
      if (/blender/.test(t)) return 'mixers-blenders';
      if (/microwave/.test(t)) return 'microwave-ovens';
      if (/electric stove/.test(t)) return 'induction-cooktops';
      if (/lunch box/.test(t)) return 'school-essentials';
      if (/wok|pan|pot/.test(t)) return 'cookware';
      if (/cup|glass|plate|fork|spoon|tray|mug/.test(t)) return 'dining-serveware';
      return 'kitchen-tools';
    case 'groceries':
      if (/protein/.test(t)) return 'health-supplements';
      if (/cat food|dog food/.test(t)) return 'pet-food';
      if (/honey|coffee|juice|soft drink|water|ice cream/.test(t)) return 'beverages-snacks';
      if (/tissue/.test(t)) return 'baby-care';
      if (/oil|rice/.test(t)) return 'staples';
      if (/milk|egg/.test(t)) return 'dairy-eggs';
      if (/beef|chicken|fish/.test(t)) return 'meat-seafood';
      return 'fruits-vegetables';
    case 'furniture':
      if (/bed\b/.test(t)) return 'beds';
      if (/sofa/.test(t)) return 'sofas';
      if (/table/.test(t)) return 'tables';
      if (/chair/.test(t)) return 'office-chairs';
      return 'bathroom-furniture';
    case 'sports-accessories':
      if (/cricket/.test(t)) return 'cricket';
      if (/tennis|shuttlecock/.test(t)) return 'racket-sports';
      if (/baseball|golf/.test(t)) return 'baseball-golf';
      return 'ball-sports';
    case 'motorcycle': return /scooter/.test(t) ? 'scooters' : 'motorcycles';
    case 'vehicle': return 'four-wheelers';
    default: throw new Error('Unmapped category ' + srcCategory);
  }
}

/** House brands for unbranded source items (all fictional, owned by the demo). */
export const HOUSE_BRAND_BY_SUB: Record<string, string> = {
  'fruits-vegetables': 'FreshNest', staples: 'FreshNest', 'dairy-eggs': 'DailyDairy', 'meat-seafood': 'OceanFarm',
  'beverages-snacks': 'SipSnack', 'pet-food': 'PawPantry', 'health-supplements': 'FitFuel', 'baby-care': 'LittleNest',
  'kitchen-tools': 'KitchenKraft', cookware: 'KitchenKraft', 'dining-serveware': 'DineWell', 'school-essentials': 'LittleNest',
  'mixers-blenders': 'VoltHome', 'microwave-ovens': 'VoltHome', 'induction-cooktops': 'VoltHome',
  'home-decor': 'Casa Craft', 'outdoor-furniture': 'Casa Craft', cricket: 'SportEdge', 'ball-sports': 'SportEdge',
  'racket-sports': 'SportEdge', 'baseball-golf': 'SportEdge', 'kids-clothing': 'TinyTrends',
  'womens-western-wear': 'Urban Muse', jewellery: 'Aurum Lane',
};

export const PALETTES: Record<string, Array<[string, string]>> = {
  phone: [['Midnight Black', '#1f2328'], ['Ocean Blue', '#2b5d9c'], ['Starlight', '#efe8dc'], ['Mint Green', '#a8d5ba'], ['Lavender', '#b9a7d6']],
  fashion: [['Black', '#111111'], ['Navy', '#1f2a4d'], ['Maroon', '#6d1a2b'], ['Olive', '#5b6236'], ['White', '#f5f5f5'], ['Beige', '#d9c7a7'], ['Red', '#c62828']],
  generic: [['Black', '#222222'], ['Grey', '#8a8a8a'], ['Blue', '#2f6fd1'], ['Red', '#c0392b'], ['White', '#f3f3f3']],
  wood: [['Walnut', '#5d4030'], ['Teak', '#a0703d'], ['White Oak', '#d8c4a0']],
};

export const INDIAN_NAMES = [
  'Aarav Sharma', 'Vivaan Gupta', 'Aditya Verma', 'Vihaan Reddy', 'Arjun Nair', 'Sai Kiran', 'Reyansh Mehta', 'Krishna Iyer',
  'Ishaan Khan', 'Shaurya Singh', 'Ananya Rao', 'Diya Patel', 'Aadhya Joshi', 'Saanvi Kulkarni', 'Pari Bansal', 'Anika Das',
  'Navya Menon', 'Myra Kapoor', 'Sara Ali', 'Kiara Shetty', 'Rohan Chatterjee', 'Kabir Malhotra', 'Rahul Yadav', 'Priya Pillai',
  'Neha Agarwal', 'Pooja Bhat', 'Sneha Desai', 'Amit Mishra', 'Vikram Rathore', 'Karthik Subramanian', 'Mohammed Irfan',
  'Fatima Siddiqui', 'Harpreet Kaur', 'Gurpreet Gill', 'Sanjay Pandey', 'Deepak Chauhan', 'Meera Krishnan', 'Lakshmi Narayan',
  'Tanvi Sawant', 'Nikhil Jain', 'Varun Saxena', 'Riya Sen', 'Abhishek Tiwari', 'Swati Dubey', 'Manish Goyal', 'Zoya Qureshi',
  'Siddharth Bose', 'Kavya Hegde', 'Yash Thakur', 'Ritika Arora',
];

export const CITIES = [
  'Bengaluru', 'Mumbai', 'New Delhi', 'Hyderabad', 'Chennai', 'Kolkata', 'Pune', 'Ahmedabad', 'Jaipur', 'Lucknow',
  'Kochi', 'Indore', 'Bhopal', 'Chandigarh', 'Nagpur', 'Patna', 'Surat', 'Coimbatore', 'Visakhapatnam', 'Guwahati',
];

/** Public, well-known PIN codes used for the serviceability demo. */
export const PINCODES: Array<[string, string, string, number]> = [
  ['560001', 'Bengaluru', 'Karnataka', 2], ['560034', 'Bengaluru', 'Karnataka', 2], ['560066', 'Bengaluru', 'Karnataka', 2],
  ['400001', 'Mumbai', 'Maharashtra', 2], ['400050', 'Mumbai', 'Maharashtra', 2], ['400076', 'Mumbai', 'Maharashtra', 2],
  ['110001', 'New Delhi', 'Delhi', 2], ['110017', 'New Delhi', 'Delhi', 2], ['110085', 'New Delhi', 'Delhi', 3],
  ['500001', 'Hyderabad', 'Telangana', 2], ['500032', 'Hyderabad', 'Telangana', 2], ['500081', 'Hyderabad', 'Telangana', 2],
  ['600001', 'Chennai', 'Tamil Nadu', 2], ['600040', 'Chennai', 'Tamil Nadu', 3], ['700001', 'Kolkata', 'West Bengal', 3],
  ['700091', 'Kolkata', 'West Bengal', 3], ['411001', 'Pune', 'Maharashtra', 3], ['411057', 'Pune', 'Maharashtra', 3],
  ['380001', 'Ahmedabad', 'Gujarat', 3], ['302001', 'Jaipur', 'Rajasthan', 4], ['226001', 'Lucknow', 'Uttar Pradesh', 4],
  ['682001', 'Kochi', 'Kerala', 4], ['452001', 'Indore', 'Madhya Pradesh', 4], ['462001', 'Bhopal', 'Madhya Pradesh', 4],
  ['160017', 'Chandigarh', 'Chandigarh', 3], ['440001', 'Nagpur', 'Maharashtra', 4], ['800001', 'Patna', 'Bihar', 5],
  ['395003', 'Surat', 'Gujarat', 4], ['641001', 'Coimbatore', 'Tamil Nadu', 4], ['530001', 'Visakhapatnam', 'Andhra Pradesh', 5],
  ['781001', 'Guwahati', 'Assam', 6], ['190001', 'Srinagar', 'Jammu and Kashmir', 7], ['744101', 'Port Blair', 'Andaman and Nicobar', 9],
];
