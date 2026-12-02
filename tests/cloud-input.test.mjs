import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readCloudJson} from '../server/request-body.mjs';
import cloud from '../server/cloud.mjs';

function request(body, headers = {}) {
  return {body, headers:{'content-type':'application/json', ...headers}};
}

test('cloud JSON accepts strings, buffers, parsed objects, and streamed UTF-8', async () => {
  const value = {name:'समीक्षा'};
  const encoded = JSON.stringify(value);
  for (const body of [value, encoded, Buffer.from(encoded)]) {
    assert.deepEqual(await readCloudJson(request(body)), value);
  }
  const bytes = Buffer.from(encoded);
  const stream = Readable.from([bytes.subarray(0, 12), bytes.subarray(12)]);
  stream.headers = {'content-type':'application/json; charset=utf-8'};
  assert.deepEqual(await readCloudJson(stream), value);
});

test('cloud JSON bounds every representation by bytes', async () => {
  const oversized = {name:'é'.repeat(2_500_000)};
  for (const body of [oversized, JSON.stringify(oversized), Buffer.from(JSON.stringify(oversized))]) {
    await assert.rejects(() => readCloudJson(request(body)), {status:413});
  }
  const stream = Readable.from([Buffer.alloc(2_500_001), Buffer.alloc(2_500_000)]);
  stream.headers = {'content-type':'application/json'};
  await assert.rejects(() => readCloudJson(stream), {status:413});
  await assert.rejects(() => readCloudJson(request({}, {'content-length':'5000001'})), {status:413});
  const atLimit = JSON.stringify({x:'a'.repeat(4_999_992)});
  assert.equal(Buffer.byteLength(atLimit), 5_000_000);
  assert.equal((await readCloudJson(request(atLimit))).x.length, 4_999_992);
});

test('cloud JSON rejects malformed bodies and misleading content types', async () => {
  for (const body of ['{', '', 'null', '[]', 'true', '42']) {
    await assert.rejects(() => readCloudJson(request(body)), {status:400});
  }
  await assert.rejects(() => readCloudJson(request({}, {'content-type':'application/json-extra'})), {status:415});
});

test('cloud handler rejects invalid requests before requiring a database', async () => {
  for (const [body, status] of [['{',400], [{x:'a'.repeat(5_000_000)},413]]) {
    const req = request(body);
    Object.assign(req, {method:'POST', url:'/api/auth/login'});
    req.headers['x-insomnia-request'] = '1';
    req.headers.origin = 'https://insomnia-iomete.vercel.app';
    const res = {
      writeHead(code, headers) { this.status = code; this.headers = headers; },
      end(text) { this.data = JSON.parse(text); },
    };
    await cloud(req, res);
    assert.equal(res.status, status);
    assert.equal(res.headers['Content-Type'], 'application/json; charset=utf-8');
    assert.equal(typeof res.data.error, 'string');
  }
});
