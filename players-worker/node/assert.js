module.exports = (value, message) => {
  if (!value) throw new Error(message || 'Assertion failed');
};
module.exports.ok = module.exports;
