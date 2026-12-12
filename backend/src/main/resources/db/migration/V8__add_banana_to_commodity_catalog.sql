INSERT INTO commodities(name, default_unit, category)
VALUES ('Banana', 'KG', 'Fruits')
ON CONFLICT (name) DO NOTHING;
