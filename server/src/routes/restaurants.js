import { Router } from 'express';
import { z } from 'zod';
import { escapeRegex, HttpError, parse } from '../lib/http.js';
import { Restaurant } from '../models/Restaurant.js';

const query = z.object({
  q: z.string().trim().max(60).default(''),
  cuisine: z.string().max(40).default(''),
  veg: z.enum(['', '1']).default(''),
  sort: z.enum(['rating', 'fast', 'cheap']).default('rating'),
});
const SORT = {
  rating: (a, b) => b.rating - a.rating,
  fast: (a, b) => a.minutes - b.minutes,
  cheap: (a, b) => a.costForTwo - b.costForTwo,
};

export function restaurantRoutes() {
  const router = Router();

  router.get('/', async (req, res) => {
    const { q, cuisine, veg, sort } = parse(query, req.query);
    const filter = {};
    if (cuisine) filter.cuisines = cuisine;
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: rx }, { cuisines: rx }, { area: rx }, { 'menu.name': rx }];
    }
    const found = await Restaurant.find(filter);
    const needle = q.toLowerCase();
    const restaurants = found
      .map((r) => ({
        ...r.toCard(),
        // Tells people why a place matched when its name does not say so.
        matches: q ? r.menu.filter((d) => d.name.toLowerCase().includes(needle)).slice(0, 3).map((d) => d.name) : [],
      }))
      .filter((r) => !veg || r.pureVeg)
      .sort((a, b) => SORT[sort](a, b) || a.name.localeCompare(b.name));
    res.json({ restaurants });
  });

  router.get('/cuisines', async (_req, res) => {
    res.json({ cuisines: (await Restaurant.distinct('cuisines')).sort() });
  });

  router.get('/:slug', async (req, res) => {
    const restaurant = await Restaurant.findOne({ slug: String(req.params.slug) });
    if (!restaurant) throw new HttpError(404, 'We could not find that restaurant');
    res.json({ restaurant: { ...restaurant.toCard(), menu: restaurant.menu } });
  });
  return router;
}
