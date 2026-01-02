import express from 'express';
import bodyParser from 'body-parser';
import cron from 'node-cron';
import dotenv from 'dotenv';
import { withClient } from './db';
import { allocateHandler, claimHandler, resolveHandler, updateStatusHandler } from './handlers';
dotenv.config();

const app = express();
app.use(bodyParser.json());

app.post('/allocate', allocateHandler);
app.post('/claim', claimHandler);
app.post('/resolve', resolveHandler);
app.post('/operator/:operatorId/status', updateStatusHandler);

app.get('/conversation/:id', async (req, res) => {
  const id = req.params.id;
  try {
    await withClient(async (client) => {
      const r = await client.query('SELECT * FROM conversation_ref WHERE id=$1', [id]);
      if (r.rowCount === 0) return res.status(404).json({ error: 'not found' });
      res.json(r.rows[0]);
    });
  } catch (e) {
    res.status(500).json({ error: 'internal' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`server listening on ${PORT}`));

cron.schedule('*/15 * * * * *', async () => {
  try {
    await withClient(async (client) => {
      const now = new Date().toISOString();
      const expired = await client.query(
        `DELETE FROM grace_period_assignment g
         WHERE g.expires_at <= $1
         RETURNING conversation_id, operator_id`,
        [now]
      );

      for (const row of expired.rows) {
        await client.query(
          `UPDATE conversation_ref
           SET state='QUEUED', assigned_operator_id=NULL, updated_at=now()
           WHERE id=$1 AND assigned_operator_id=$2 AND state='ALLOCATED'`,
          [row.conversation_id, row.operator_id]
        );
      }
    });
  } catch (err) {
    console.error('grace worker error', err);
  }
});
