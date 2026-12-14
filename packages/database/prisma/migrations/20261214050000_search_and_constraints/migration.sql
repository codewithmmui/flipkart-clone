-- Full-text + fuzzy search (PostgreSQL). The search service is behind an interface
-- so Elasticsearch/OpenSearch can replace it later without touching callers.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Denormalised search document kept up to date by trigger (brand/category names live in other tables).
ALTER TABLE "Product" ADD COLUMN "searchText" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "searchVector" tsvector;

CREATE OR REPLACE FUNCTION kartzy_product_search_refresh() RETURNS trigger AS $$
DECLARE
  b TEXT; c TEXT; pc TEXT;
BEGIN
  SELECT name INTO b FROM "Brand" WHERE id = NEW."brandId";
  SELECT cat.name, parent.name INTO c, pc FROM "Category" cat LEFT JOIN "Category" parent ON parent.id = cat."parentId" WHERE cat.id = NEW."categoryId";
  NEW."searchText" := lower(coalesce(NEW.title,'') || ' ' || coalesce(b,'') || ' ' || coalesce(c,'') || ' ' || coalesce(pc,''));
  NEW."searchVector" :=
      setweight(to_tsvector('simple', coalesce(NEW.title,'')), 'A') ||
      setweight(to_tsvector('simple', coalesce(b,'')), 'A') ||
      setweight(to_tsvector('simple', coalesce(c,'') || ' ' || coalesce(pc,'')), 'B') ||
      setweight(to_tsvector('english', coalesce(array_to_string(NEW.highlights,' '),'')), 'C') ||
      setweight(to_tsvector('english', coalesce(NEW.description,'')), 'D');
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER product_search_refresh BEFORE INSERT OR UPDATE OF title, description, highlights, "brandId", "categoryId"
ON "Product" FOR EACH ROW EXECUTE FUNCTION kartzy_product_search_refresh();

CREATE INDEX "Product_searchVector_idx" ON "Product" USING GIN ("searchVector");
CREATE INDEX "Product_searchText_trgm_idx" ON "Product" USING GIN ("searchText" gin_trgm_ops);
CREATE INDEX "Product_title_trgm_idx" ON "Product" USING GIN (lower(title) gin_trgm_ops);
CREATE INDEX "Brand_name_trgm_idx" ON "Brand" USING GIN (lower(name) gin_trgm_ops);
CREATE INDEX "Product_attributes_idx" ON "Product" USING GIN (attributes jsonb_path_ops);

-- Integrity guards (defence in depth on top of service-level validation)
ALTER TABLE "Inventory" ADD CONSTRAINT inventory_non_negative CHECK (quantity >= 0 AND reserved >= 0 AND reserved <= quantity);
ALTER TABLE "Review" ADD CONSTRAINT review_rating_range CHECK (rating BETWEEN 1 AND 5);
ALTER TABLE "CartItem" ADD CONSTRAINT cart_qty_range CHECK (quantity BETWEEN 1 AND 10);
ALTER TABLE "ProductVariant" ADD CONSTRAINT variant_price_valid CHECK (price > 0 AND mrp >= price);
ALTER TABLE "Product" ADD CONSTRAINT product_price_valid CHECK (price > 0 AND mrp >= price);
ALTER TABLE "Order" ADD CONSTRAINT order_total_non_negative CHECK (total >= 0);
