// Single source of truth for business details (NAP), services and cities.
// Change something here and it updates everywhere on the site.

export const site = {
  name: 'Jax Teller Brick Pavers',
  legalName: 'Jax Teller Inc.',
  url: 'https://jaxtellerbrickpavers.com',
  phone: '(407) 907-8308',
  phoneHref: 'tel:+14079078308',
  email: 'jaxtellerbrickpavers@gmail.com',
  address: {
    street: '616 9th St NW',
    city: 'Largo',
    state: 'FL',
    zip: '33770',
  },
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Jax+Teller+Brick+Pavers+616+9th+St+NW+Largo+FL+33770',
  // Matches the hours in the business schema (pulled from the Google Business Profile).
  hours: [
    { days: 'Monday to Friday', time: '7 AM to 6 PM' },
    { days: 'Saturday', time: '8 AM to 12 PM' },
    { days: 'Sunday', time: 'Closed' },
  ],
  since: 2018,
  rating: { value: '5.0', count: 44 },
  offer: 'Up to 10% off new brick paver installations',
  social: {
    facebook: 'https://www.facebook.com/profile.php?id=61564529925345',
    instagram: 'https://www.instagram.com/jaxtellerbrickpavers/',
  },
};

export type Service = {
  slug: string;
  name: string;
  short: string;
  tagline: string;
  image: string;
  body: string[];
  includes: string[];
};

// Body copy is the client's existing copy with a light edit.
export const services: Service[] = [
  {
    slug: 'paver-driveways',
    name: 'Paver driveways',
    short: 'New brick paver driveways and driveway repairs.',
    tagline: "Transform your home's entrance with a durable, good-looking paver driveway.",
    image: 'driveway-modern-home',
    body: [
      "Our driveway service is focused on one thing: giving your home an entrance that looks great and holds up. We install brick paver driveways with quality materials, so the finished drive is as durable as it is attractive.",
      "Our crew handles both new installations and repairs, and we build every driveway on a properly prepared base so it lasts. A new paver driveway adds curb appeal and value to your property, and we take care with every cut, border and joint.",
      "Whether you're installing a new driveway or fixing an existing one, contact us for a free quote.",
    ],
    includes: [
      'Removal of old concrete, asphalt or pavers',
      'Compacted base built for vehicle traffic',
      'Borders, aprons and garage transitions',
      'Color and pattern selection with samples',
      'Repairs to sunken or shifted driveway sections',
    ],
  },
  {
    slug: 'paver-pool-decks',
    name: 'Paver pool decks',
    short: 'Slip-resistant paver and travertine pool decks.',
    tagline: 'Upgrade your pool area with a custom, slip-resistant paver pool deck.',
    image: 'pool-deck-travertine',
    body: [
      "Our pool deck service is about making the area around your pool a place you want to spend time. We design and install custom brick paver pool decks with quality materials chosen to be good-looking, durable and comfortable underfoot.",
      "Our crew is experienced in both new installs and repairs. A finished pool deck adds charm and value to your property, and we hold every job to a high standard of craftsmanship and detail.",
      "Whether you want a new pool deck or need to repair an existing one, contact us for a free quote.",
    ],
    includes: [
      'Paver and travertine pool deck installation',
      'Pool coping and deck edge details',
      'Drainage planned around the pool and enclosure',
      'Deck extensions and resurfacing over old concrete',
      'Cleaning and sealing for pool decks',
    ],
  },
  {
    slug: 'backyard-pavers-patios',
    name: 'Backyard paver patios',
    short: 'Patios, fire pit areas and outdoor living spaces.',
    tagline: 'Create a comfortable, functional outdoor living space with a backyard paver patio.',
    image: 'patio-courtyard',
    body: [
      "Our backyard patio service turns your outdoor space into a charming, functional area built around how you live. Whether you want a cozy spot to relax or a larger space for gatherings, we design and install custom brick patios to fit.",
      "We use quality materials for patios that look good and last. Our crew is experienced in both installation and repair, and a well-built patio adds value to your property.",
      "Whether you're creating a new patio or restoring an existing one, contact us for a free quote.",
    ],
    includes: [
      'Custom patio layouts and patterns',
      'Fire pit and seating areas',
      'Patio extensions that match existing pavers',
      'Steps, landings and level changes',
      'Edges and borders at lawn and garden beds',
    ],
  },
  {
    slug: 'paver-walkways',
    name: 'Paver walkways',
    short: 'Front entries, side yards and garden paths.',
    tagline: "Upgrade your home's pathways with stylish, sturdy paver walkways.",
    image: 'walkway-curved-red',
    body: [
      "Our walkway service upgrades the paths around your home with custom brick walkways that combine good looks with function. Our designs guide you around your property with reliability and quality you can see.",
      "We use quality materials so your walkway stays durable and attractive. Our crew is experienced in both installation and repair, and a well-built walkway adds charm and value to your property.",
      "Whether you need a new walkway or repairs to an existing one, contact us for a free quote.",
    ],
    includes: [
      'Front entry and porch walkways',
      'Side yard and gate paths',
      'Garden paths and curved layouts',
      'Borders and edge restraints',
      'Walkway repairs and resetting',
    ],
  },
  {
    slug: 'pressure-washing-and-sealing',
    name: 'Pressure washing and sealing',
    short: 'Cleaning, re-sanding and sealing existing pavers.',
    tagline: 'Protect your investment with professional paver cleaning and sealing.',
    image: 'sealing-patio',
    body: [
      "Our sealing service protects your investment by applying quality sealers that keep your brick surfaces resistant to weather, stains and wear. We clean the surface thoroughly first, then seal it for lasting protection.",
      "Our crew is experienced in both application and maintenance. By protecting your brick surfaces, sealing adds value and durability to your property.",
      "Whether you need sealing for a new installation or maintenance for existing pavers, contact us for a free quote.",
    ],
    includes: [
      'Pressure washing of driveways, patios and pool decks',
      'Joint sand replacement',
      'Sealer application',
      'Stain and efflorescence cleanup',
      'Maintenance sealing on a regular schedule',
    ],
  },
  {
    slug: 'paver-repairs-and-installation',
    name: 'Paver repairs and installation',
    short: 'Fixing sunken, cracked or shifted pavers.',
    tagline: 'Keep your paver work in top condition with professional repair and installation.',
    image: 'repair-patio',
    body: [
      "Our repair and installation service keeps your brickwork in top shape. From fixing cracks and restoring old brick to installing new surfaces, we make sure your brickwork looks its best and stands the test of time.",
      "Our crew is experienced in both repair and installation and uses quality materials and proven techniques for a durable, good-looking result. Maintaining and upgrading your brick surfaces adds value and appeal to your property.",
      "Whether you need repairs to existing brickwork or a new installation, contact us for a free quote.",
    ],
    includes: [
      'Sunken and uneven paver repair',
      'Root, plumbing and utility trench restoration',
      'Replacing cracked or stained pavers',
      'Storm damage repairs',
      'Re-leveling and base correction',
    ],
  },
];

export type City = {
  slug: string;
  name: string;
  intro: string;
  notes: string[];
};

// The seven cities in the service area.
export const cities: City[] = [
  {
    slug: 'largo-fl',
    name: 'Largo',
    intro: "Largo is home base. Our shop is at 616 9th St NW, so most Largo jobs are a short drive away, and that makes it easy to come out for estimates, check on a project or handle a repair quickly.",
    notes: [
      'We work all over Largo, from older neighborhoods near downtown to newer homes off Ulmerton and East Bay.',
      'Many Largo homes have original concrete driveways and patios that are ready to be replaced with pavers.',
      'Driveway work can require city permits. We walk you through what your project needs.',
    ],
  },
  {
    slug: 'clearwater-fl',
    name: 'Clearwater',
    intro: "Clearwater sits right on Largo's northern border, so it's one of the areas we work in most. We install and repair paver driveways, pool decks, patios and walkways throughout the city.",
    notes: [
      'Pool decks and lanai patios are some of our most common Clearwater projects.',
      'Coastal and low-lying properties need careful base prep and drainage, and we plan for both.',
      'Clearwater runs its own building department, and we will tell you what permits your project needs.',
    ],
  },
  {
    slug: 'st-petersburg-fl',
    name: 'St. Petersburg',
    intro: "We install and repair pavers across St. Petersburg, from older bungalow neighborhoods to newer pool homes. Many St. Pete projects start with replacing a cracked concrete driveway or walkway.",
    notes: [
      'Older St. Pete homes often have narrow driveways and walkways that benefit from a new layout.',
      'Storm repairs, including sunken and shifted pavers, are a common request after heavy rain and flooding.',
      'St. Petersburg has its own permit process, and we help you understand it before work starts.',
    ],
  },
  {
    slug: 'seminole-fl',
    name: 'Seminole',
    intro: "Seminole borders Largo to the west, and its neighborhoods are full of single-family pool homes. Pool decks, patios and driveway upgrades make up most of our work here.",
    notes: [
      'Paver and travertine pool decks are a natural fit for Seminole pool homes.',
      'Patio extensions are common when a family wants more space around the pool or lanai.',
      'We are close enough to Seminole to schedule estimates quickly.',
    ],
  },
  {
    slug: 'dunedin-fl',
    name: 'Dunedin',
    intro: "We install and repair pavers throughout Dunedin. Front entries, walkways and backyard patios that fit the character of older homes are popular projects here.",
    notes: [
      'Walkways and front entries are a simple way to add curb appeal to Dunedin homes.',
      'Permeable pavers are an option for patios and walkways where drainage is a concern.',
      'We plan every project around trees, roots and existing landscaping.',
    ],
  },
  {
    slug: 'palm-harbor-fl',
    name: 'Palm Harbor',
    intro: "Palm Harbor homeowners call us for paver driveways, pool decks and outdoor living areas. Larger lots here leave room for patios, fire pit areas and connected walkways.",
    notes: [
      'Driveway replacements and extensions are a common Palm Harbor project.',
      'Pool decks and fire pit patios are popular in the larger backyards here.',
      'Sealing keeps pavers looking new between projects.',
    ],
  },
  {
    slug: 'pinellas-park-fl',
    name: 'Pinellas Park',
    intro: "Pinellas Park is just southeast of Largo, and we handle everything from new paver driveways to repairs for sunken or uneven pavers.",
    notes: [
      'Repairs for sunken pavers after heavy rain are a frequent Pinellas Park request.',
      'Replacing a concrete driveway with pavers is one of the most popular upgrades here.',
      'We give clear estimates so you know the scope before work starts.',
    ],
  },
];

export const nav = [
  { href: '/about-us/', label: 'About' },
  { href: '/services/', label: 'Services', children: services.map((s) => ({ href: `/${s.slug}/`, label: s.name })) },
  { href: '/service-areas/', label: 'Service areas', children: cities.map((c) => ({ href: `/service-areas/${c.slug}/`, label: c.name })) },
  { href: '/projects/', label: 'Projects' },
  { href: '/testimonials/', label: 'Reviews' },
  { href: '/blog/', label: 'Blog' },
  { href: '/faq/', label: 'FAQ' },
];

export const swatches = [
  { slug: 'scandina-gray', name: 'Scandina Gray', note: 'Clean, modern, elegant.' },
  { slug: 'titanium', name: 'Titanium', note: 'Contemporary, sleek, refined.' },
  { slug: 'rio', name: 'Rio', note: 'Warm, natural, timeless.' },
  { slug: 'amaretto', name: 'Amaretto', note: 'Rich, earthy, classic.' },
  { slug: 'napoli', name: 'Napoli', note: 'Balanced, warm, versatile.' },
  { slug: 'slate', name: 'Slate', note: 'Bold, modern, sophisticated.' },
];
