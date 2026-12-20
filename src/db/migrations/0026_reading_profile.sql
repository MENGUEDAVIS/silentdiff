CREATE TABLE reading_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  preferences JSONB NOT NULL CHECK (jsonb_typeof(preferences) = 'object')
);
