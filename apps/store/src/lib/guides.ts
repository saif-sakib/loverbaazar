import { isIndexableAt, publicImage, recordSEO, summary } from "./seo";
import { catUrl, cats, posts, products } from "./shop";

const topics = new Map([
  ["rice-cooker-buying-guide-bangladesh", ["rice-cooker"]],
  ["difference-between-infrared-induction-cookware", ["induction-infrared"]],
  ["pressure-cooker-cookware-price-guide-bangladesh", ["pressure-cooker", "nonstick", "anodized", "dc", "stainless-steel-cookware"]],
  ["plastic-wardrobe-almirah-chair-price-guide-bangladesh", ["wardrobe", "rfl-wardrobe", "almirah", "rfl-almirah", "akij-almirah", "chair", "rfl-chair", "table", "rfl-table", "kitchen-rack", "shoe-rack"]],
  ["kitchen-appliances-price-guide-bangladesh", ["electric-kettle", "mixer-grinder", "gas-stove", "rice-cooker", "induction-infrared", "pressure-cooker"]],
]);

const catalogCategories = new Set(products.flatMap(product => product.cats));
const activeCategories = new Map(cats
  .filter(category => catalogCategories.has(category.slug) && isIndexableAt(recordSEO(category, ""), catUrl(category)))
  .map(category => [category.slug, category]));

export const publishedArticles = posts.flatMap(post => {
  const path = `/${post.slug}/`;
  const description = summary(post.excerpt || post.html) || post.title;
  const seo = recordSEO(post, description);
  if (!isIndexableAt(seo, path)) return [];

  const categories = (topics.get(post.slug) || []).map(slug => activeCategories.get(slug)).filter(Boolean);
  const category = categories[0];
  const photoProducts = category ? products.filter(product => product.cats.includes(category.slug) && product.images[0]?.src) : [];
  const representative = photoProducts.find(product => product.inStock) || photoProducts[0];
  const image = seo.image || publicImage(post.image) || publicImage(representative?.images[0]?.src);
  return [{ post, path, description, categories, image }];
});

const articlesBySlug = new Map(publishedArticles.map(article => [article.post.slug, article]));
export const buyingGuides = [...topics.keys()].flatMap(slug => {
  const article = articlesBySlug.get(slug);
  return article ? [article] : [];
});

export function guidesForCategories(slugs: string[]) {
  return buyingGuides.filter(guide => guide.categories.some(category => slugs.includes(category.slug)));
}
