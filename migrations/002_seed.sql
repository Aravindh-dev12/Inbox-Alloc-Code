INSERT INTO tenant_settings (tenant_id, alpha, beta)
VALUES ('11111111-1111-1111-1111-111111111111', 0.6, 0.4);

INSERT INTO inbox (id, tenant_id, phone_number, display_name)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', '+10000000001', 'Support');

INSERT INTO operator (id, tenant_id, role)
VALUES 
('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'OPERATOR'),
('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'MANAGER');

INSERT INTO operator_inbox_subscription (operator_id, inbox_id)
VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

INSERT INTO conversation_ref (id, tenant_id, inbox_id, external_conversation_id, customer_phone_number, state, last_message_at, message_count)
VALUES
(uuid_generate_v4(), '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'ext-1', '+19999990001', 'QUEUED', now() - interval '5 minutes', 2),
(uuid_generate_v4(), '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'ext-2', '+19999990002', 'QUEUED', now() - interval '2 minutes', 1),
(uuid_generate_v4(), '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'ext-3', '+19999990003', 'QUEUED', now() - interval '30 minutes', 5);
