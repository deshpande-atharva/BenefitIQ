CREATE TABLE app.schema_info (
  key text PRIMARY KEY,
  value text NOT NULL
);

INSERT INTO app.schema_info (key, value) VALUES ('schema_family', 'benefitiq');

GRANT SELECT ON app.schema_info TO benefitiq_app;
