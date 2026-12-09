ALTER TABLE orders
  ADD COLUMN address_line TEXT NOT NULL DEFAULT '',
  ADD COLUMN locality TEXT NOT NULL DEFAULT '',
  ADD COLUMN district_code TEXT NOT NULL DEFAULT '',
  ADD COLUMN district TEXT NOT NULL DEFAULT '',
  ADD COLUMN division TEXT NOT NULL DEFAULT '',
  ADD COLUMN delivered_at TIMESTAMPTZ;

UPDATE orders o
SET delivered_at = coalesce(
  (SELECT max(e.at) FROM order_events e WHERE e.order_id = o.id AND e.status = 'delivered'),
  o.created_at
)
WHERE o.status = 'delivered';

-- Keep the timestamp and status in the same transaction, including during API rollbacks.
CREATE FUNCTION set_order_delivered_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.delivered_at := coalesce(NEW.delivered_at, NEW.created_at);
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    NEW.delivered_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER order_delivered_at BEFORE INSERT OR UPDATE OF status ON orders
  FOR EACH ROW WHEN (NEW.status = 'delivered') EXECUTE FUNCTION set_order_delivered_at();

ALTER TABLE orders ADD CONSTRAINT delivered_order_has_timestamp CHECK (status <> 'delivered' OR delivered_at IS NOT NULL);
CREATE INDEX orders_delivered_recent ON orders(delivered_at) WHERE status = 'delivered';
