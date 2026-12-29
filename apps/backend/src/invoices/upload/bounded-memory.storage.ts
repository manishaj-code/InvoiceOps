// Multer storage that keeps at most `maxBytes` of a file in memory. A larger file
// is drained and reported with its real size, so it can be rejected on its own
// without failing the other files of the same request.
import type { StorageEngine } from 'multer';

export function boundedMemoryStorage(maxBytes: number): StorageEngine {
  return {
    _handleFile(_req, file, callback) {
      let chunks: Buffer[] = [];
      let size = 0;
      file.stream.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size <= maxBytes) chunks.push(chunk);
        else chunks = [];
      });
      file.stream.on('error', (error) => callback(error));
      file.stream.on('end', () =>
        callback(null, { buffer: Buffer.concat(chunks), size }),
      );
    },
    _removeFile(_req, _file, callback) {
      callback(null);
    },
  };
}
