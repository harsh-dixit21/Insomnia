const maximumBytes = 5_000_000;

function reject(status, message) {
  throw Object.assign(new Error(message), {status});
}

export async function readCloudJson(req) {
  const mediaType = req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') reject(415, 'Use application/json.');
  if (Number(req.headers['content-length']) > maximumBytes) {
    reject(413, 'Request is too large (maximum 5 MB).');
  }

  let value;
  try {
    if (req.body !== undefined) {
      const encoded = Buffer.isBuffer(req.body) ? req.body
        : typeof req.body === 'string' ? Buffer.from(req.body)
        : Buffer.from(JSON.stringify(req.body));
      if (encoded.length > maximumBytes) reject(413, 'Request is too large (maximum 5 MB).');
      value = JSON.parse(encoded.toString('utf8'));
    } else {
      const chunks = [];
      let bytes = 0;
      // Preserve the stream on early rejection so the handler can send JSON.
      for await (const chunk of req.iterator({destroyOnReturn:false})) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.length;
        if (bytes > maximumBytes) reject(413, 'Request is too large (maximum 5 MB).');
        chunks.push(buffer);
      }
      value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    }
  } catch (error) {
    if (error.status) throw error;
    reject(400, 'Invalid JSON body.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    reject(400, 'Expected a JSON object.');
  }
  return value;
}
