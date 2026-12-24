function gunzip(data, done) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  new Response(stream).arrayBuffer().then((result) => done(null, Buffer.from(result)), done);
}
module.exports = { gunzip };
