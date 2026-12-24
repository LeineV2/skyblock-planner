// index.js puts its own get() here before the library uses it.
module.exports = { get: null, isAxiosError: () => false };
