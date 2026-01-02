
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE tenant_settings (
  tenant_id uuid PRIMARY KEY,
  alpha numeric NOT NULL DEFAULT 0.6,
  beta numeric NOT NULL DEFAULT 0.4
);

CREATE TABLE inbox (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL,
  phone_number text NOT NULL,
  display_name text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (tenant_id, phone_number)
);

CREATE TABLE operator (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL,
  role varchar(16) NOT NULL CHECK (role IN ('OPERATOR','MANAGER','ADMIN')),
  created_at timestamptz DEFAULT now()
);

CREATE TABLE operator_inbox_subscription (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  operator_id uuid NOT NULL REFERENCES operator(id) ON DELETE CASCADE,
  inbox_id uuid NOT NULL REFERENCES inbox(id) ON DELETE CASCADE,
  UNIQUE (operator_id, inbox_id)
);

CREATE TABLE conversation_ref (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL,
  inbox_id uuid NOT NULL REFERENCES inbox(id) ON DELETE CASCADE,
  external_conversation_id text,
  customer_phone_number text,
  state varchar(16) NOT NULL CHECK (state IN ('QUEUED','ALLOCATED','RESOLVED')) DEFAULT 'QUEUED',
  assigned_operator_id uuid NULL REFERENCES operator(id),
  last_message_at timestamptz,
  message_count integer DEFAULT 0,
  priority_score numeric DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  resolved_at timestamptz NULL
);

CREATE INDEX idx_conv_state_inbox_lastmsg ON conversation_ref (state, inbox_id, last_message_at DESC);
CREATE INDEX idx_conv_assigned ON conversation_ref (assigned_operator_id);
CREATE INDEX idx_conv_tenant ON conversation_ref (tenant_id);

CREATE TABLE label (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL,
  inbox_id uuid NOT NULL REFERENCES inbox(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text,
  created_by uuid,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE conversation_label (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id uuid NOT NULL REFERENCES conversation_ref(id) ON DELETE CASCADE,
  label_id uuid NOT NULL REFERENCES label(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE (conversation_id, label_id)
);

CREATE TABLE operator_status (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  operator_id uuid NOT NULL UNIQUE REFERENCES operator(id) ON DELETE CASCADE,
  status varchar(16) NOT NULL CHECK (status IN ('AVAILABLE','OFFLINE')),
  last_status_change_at timestamptz DEFAULT now()
);

CREATE TABLE grace_period_assignment (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id uuid NOT NULL REFERENCES conversation_ref(id) ON DELETE CASCADE,
  operator_id uuid NOT NULL REFERENCES operator(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  reason varchar(16) NOT NULL CHECK (reason IN ('OFFLINE','MANUAL')),
  created_at timestamptz DEFAULT now(),
  UNIQUE (conversation_id, operator_id)
);

CREATE INDEX idx_grace_expires ON grace_period_assignment (expires_at);
