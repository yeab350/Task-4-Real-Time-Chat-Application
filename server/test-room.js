const assert = require('assert');
const { privateRoomName } = require('./utils/room');

function run() {
  // deterministic order
  const a = '5f50c31b1c9d440000a1a111';
  const b = '5f50c31b1c9d440000a1a222';
  const r1 = privateRoomName(a, b);
  const r2 = privateRoomName(b, a);
  assert.strictEqual(r1, r2, 'Private room name should be order-independent');
  assert.ok(r1.startsWith('private:'), 'Private room name should include private prefix');
  console.log('room util test passed', r1);
}

run();
