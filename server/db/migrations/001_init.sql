create table users (
  id bigserial primary key,
  username text unique not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table pdf_files (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  filename text not null,
  pdf_data bytea not null,
  created_at timestamptz not null default now()
);

create table chunks (
  id bigserial primary key,
  document_id bigint not null references pdf_files(id) on delete cascade,
  user_id bigint not null,
  page int,
  chunk_index int not null,
  content text not null,
  embedding vector(768),
  tsv tsvector generated always as (to_tsvector('english', content)) stored
);

create index chunks_embedding_idx on chunks using hnsw (embedding vector_cosine_ops);
create index chunks_tsv_idx on chunks using gin (tsv);
create index chunks_user_idx on chunks (user_id);

create table chat_session (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  session_name text not null default 'temp',
  created_at timestamptz not null default now()
);

create table chat_messages (
  id bigserial primary key,
  session_id bigint not null references chat_session(id) on delete cascade,
  question text not null,
  answer text not null,
  sources jsonb,
  created_at timestamptz not null default now()
);
create index chat_messages_session_idx on chat_messages (session_id, id);