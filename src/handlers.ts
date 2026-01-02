import { Request, Response } from 'express';
import { withClient } from './db';

async function getSubscribedInboxIds(client: any, operatorId: string) {
  const r = await client.query(
    `SELECT inbox_id FROM operator_inbox_subscription WHERE operator_id = $1`,
    [operatorId]
  );
  return r.rows.map((r: any) => r.inbox_id);
}


export async function allocateHandler(req: Request, res: Response) {
  const { operator_id } = req.body;
  if (!operator_id) return res.status(400).json({ error: 'operator_id required' });

  try {
    const out = await withClient(async (client) => {
      await client.query('BEGIN');

      const inboxIds = await getSubscribedInboxIds(client, operator_id);
      if (inboxIds.length === 0) {
        await client.query('COMMIT');
        return { status: 404, body: { error: 'no subscribed inboxes' } };
      }

      const candidatesRes = await client.query(
        `
        SELECT *
        FROM conversation_ref
        WHERE state = 'QUEUED'
          AND inbox_id = ANY($1)
        ORDER BY last_message_at DESC NULLS LAST, created_at DESC
        LIMIT 100
        FOR UPDATE SKIP LOCKED
        `,
        [inboxIds]
      );

      const candidates = candidatesRes.rows;
      if (candidates.length === 0) {
        await client.query('COMMIT');
        return { status: 200, body: { message: 'no candidates' } };
      }

      const tenantId = candidates[0].tenant_id;
      const settings = await client.query(
        `SELECT alpha, beta FROM tenant_settings WHERE tenant_id = $1`,
        [tenantId]
      );

      const alpha = Number(settings.rows[0]?.alpha ?? 0.6);
      const beta = Number(settings.rows[0]?.beta ?? 0.4);

      const now = Date.now();

      const messageCounts = candidates.map((c: any) => c.message_count ?? 0);
      const delays = candidates.map((c: any) => {
        const t = c.last_message_at
          ? new Date(c.last_message_at).getTime()
          : new Date(c.created_at).getTime();
        return (now - t) / 1000;
      });

      const minMC = Math.min(...messageCounts);
      const maxMC = Math.max(...messageCounts);
      const minD = Math.min(...delays);
      const maxD = Math.max(...delays);

      const normalize = (v: number, min: number, max: number) =>
        max === min ? 0.5 : (v - min) / (max - min);

      const scored = candidates.map((c: any, i: number) => ({
        conv: c,
        score:
          alpha * normalize(messageCounts[i], minMC, maxMC) +
          beta * normalize(delays[i], minD, maxD),
      }));

      scored.sort((a: { score: number; }, b: { score: number; }) => b.score - a.score);

      const chosen = scored[0].conv;

      const upd = await client.query(
        `
        UPDATE conversation_ref
        SET state = 'ALLOCATED',
            assigned_operator_id = $1,
            priority_score = $2,
            updated_at = now()
        WHERE id = $3
          AND state = 'QUEUED'
        RETURNING *
        `,
        [operator_id, scored[0].score, chosen.id]
      );

      if (upd.rowCount === 0) {
        await client.query('ROLLBACK');
        return { status: 409, body: { error: 'allocation failed' } };
      }

      await client.query('COMMIT');
      return { status: 200, body: { conversation: upd.rows[0] } };
    });

    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'internal error' });
  }
}

/**
 * POST /claim
 * body: { operator_id, conversation_id }
 */
export async function claimHandler(req: Request, res: Response) {
  const { operator_id, conversation_id } = req.body;
  if (!operator_id || !conversation_id) {
    return res.status(400).json({ error: 'missing fields' });
  }

  try {
    const out = await withClient(async (client) => {
      await client.query('BEGIN');

      const sel = await client.query(
        `SELECT * FROM conversation_ref WHERE id = $1 FOR UPDATE`,
        [conversation_id]
      );

      if (sel.rowCount === 0) {
        await client.query('ROLLBACK');
        return { status: 404, body: { error: 'not found' } };
      }

      if (sel.rows[0].state !== 'QUEUED') {
        await client.query('ROLLBACK');
        return { status: 409, body: { error: 'already taken' } };
      }

      const upd = await client.query(
        `
        UPDATE conversation_ref
        SET state = 'ALLOCATED',
            assigned_operator_id = $1,
            updated_at = now()
        WHERE id = $2
        RETURNING *
        `,
        [operator_id, conversation_id]
      );

      await client.query('COMMIT');
      return { status: 200, body: { conversation: upd.rows[0] } };
    });

    return res.status(out.status).json(out.body);
  } catch {
    return res.status(500).json({ error: 'internal error' });
  }
}

/**
 * POST /resolve
 * body: { operator_id, conversation_id }
 */
export async function resolveHandler(req: Request, res: Response) {
  const { operator_id, conversation_id } = req.body;
  if (!operator_id || !conversation_id) {
    return res.status(400).json({ error: 'missing fields' });
  }

  try {
    const out = await withClient(async (client) => {
      await client.query('BEGIN');

      const sel = await client.query(
        `SELECT * FROM conversation_ref WHERE id = $1 FOR UPDATE`,
        [conversation_id]
      );

      if (sel.rowCount === 0) {
        await client.query('ROLLBACK');
        return { status: 404, body: { error: 'not found' } };
      }

      const conv = sel.rows[0];
      if (conv.state === 'RESOLVED') {
        await client.query('COMMIT');
        return { status: 200, body: { message: 'already resolved' } };
      }

      if (conv.assigned_operator_id !== operator_id) {
        await client.query('ROLLBACK');
        return { status: 403, body: { error: 'not owner' } };
      }

      const upd = await client.query(
        `
        UPDATE conversation_ref
        SET state = 'RESOLVED',
            resolved_at = now(),
            updated_at = now()
        WHERE id = $1
        RETURNING *
        `,
        [conversation_id]
      );

      await client.query('COMMIT');
      return { status: 200, body: { conversation: upd.rows[0] } };
    });

    return res.status(out.status).json(out.body);
  } catch {
    return res.status(500).json({ error: 'internal error' });
  }
}

/**
 * POST /operator/:operatorId/status
 * body: { status, grace_seconds? }
 */
export async function updateStatusHandler(req: Request, res: Response) {
  const operatorId = req.params.operatorId;
  const { status, grace_seconds } = req.body;

  if (!['AVAILABLE', 'OFFLINE'].includes(status)) {
    return res.status(400).json({ error: 'invalid status' });
  }

  try {
    await withClient(async (client) => {
      await client.query('BEGIN');

      await client.query(
        `
        INSERT INTO operator_status (operator_id, status, last_status_change_at)
        VALUES ($1, $2, now())
        ON CONFLICT (operator_id)
        DO UPDATE SET status = EXCLUDED.status,
                      last_status_change_at = EXCLUDED.last_status_change_at
        `,
        [operatorId, status]
      );

      if (status === 'OFFLINE') {
        const grace = Number(grace_seconds ?? 60);
        const resRows = await client.query(
          `SELECT id FROM conversation_ref WHERE assigned_operator_id = $1 AND state = 'ALLOCATED'`,
          [operatorId]
        );

        for (const row of resRows.rows) {
          await client.query(
            `
            INSERT INTO grace_period_assignment (conversation_id, operator_id, expires_at, reason)
            VALUES ($1, $2, now() + ($3 || ' seconds')::interval, 'OFFLINE')
            ON CONFLICT (conversation_id, operator_id) DO NOTHING
            `,
            [row.id, operatorId, grace]
          );
        }
      } else {
        await client.query(
          `DELETE FROM grace_period_assignment WHERE operator_id = $1`,
          [operatorId]
        );
      }

      await client.query('COMMIT');
    });

    res.json({ status: 'ok' });
  } catch {
    res.status(500).json({ error: 'internal error' });
  }
}
